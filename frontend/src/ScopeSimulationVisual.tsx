import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { ProjectState, Scenario } from './types'
import { buildCounterfactualGraph, cleanText, shortText, type GraphModel, type GraphNode, type NodeKind, type PathKey, type Vec3 } from './counterfactualGraph'

const PATH_COLORS = { a: '#68c6b5', b: '#a99bd2', source: '#e7eeeb' } as const
const NODE_COLOR: Record<NodeKind, string> = {
  root: '#e7eeeb', interpretation: '#c9e4df', assumption: '#8dcfc2', failure: '#8cb7b5',
  requirement: '#6cb9ab', decision: '#8a7fb7', deliverable: '#a89bcf', consequence: '#d2c9a9', residual: '#d2b98c',
}

type Props = {
  scenario: Scenario
  project: ProjectState
  selectedPath: 'a' | 'b'
  previewActive?: boolean
  onSelectPath?: (path: 'a' | 'b') => void
}

function disposeGraphGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  group.traverse((object) => {
    const renderable = object as THREE.Mesh
    if (!renderable.isMesh) return
    if (renderable.geometry) geometries.add(renderable.geometry)
    const meshMaterials = Array.isArray(renderable.material) ? renderable.material : renderable.material ? [renderable.material] : []
    meshMaterials.forEach((material) => {
      materials.add(material)
      Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) textures.add(value) })
    })
  })
  textures.forEach((texture) => texture.dispose())
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
  group.clear()
}

function geometryFor(kind: NodeKind, path: PathKey, mobile: boolean): THREE.BufferGeometry {
  // Each interpretation has a distinct visual grammar while node shapes still
  // communicate the same semantic role on both branches.
  const isA = path === 'a'
  switch (kind) {
    case 'root': return new THREE.SphereGeometry(0.31, mobile ? 10 : 18, mobile ? 8 : 14)
    case 'interpretation': return isA ? new THREE.OctahedronGeometry(0.29, 0) : new THREE.IcosahedronGeometry(0.29, 0)
    case 'assumption': return isA ? new THREE.TetrahedronGeometry(0.26, 0) : new THREE.DodecahedronGeometry(0.25, 0)
    case 'failure': return isA ? new THREE.DodecahedronGeometry(0.25, 0) : new THREE.OctahedronGeometry(0.27, 0)
    case 'requirement': return isA ? new THREE.BoxGeometry(0.34, 0.27, 0.22) : new THREE.CylinderGeometry(0.18, 0.18, 0.24, 6)
    case 'decision': return isA ? new THREE.ConeGeometry(0.24, 0.36, 6) : new THREE.CylinderGeometry(0.20, 0.20, 0.30, 4)
    case 'deliverable': return isA ? new THREE.BoxGeometry(0.31, 0.31, 0.25) : new THREE.CylinderGeometry(0.21, 0.21, 0.27, 8)
    case 'consequence': return isA ? new THREE.IcosahedronGeometry(0.27, 0) : new THREE.SphereGeometry(0.27, 12, 9)
    case 'residual': return isA ? new THREE.TorusGeometry(0.25, 0.075, mobile ? 5 : 7, mobile ? 12 : 20) : new THREE.TorusKnotGeometry(0.20, 0.065, mobile ? 18 : 36, mobile ? 4 : 6)
  }
}

function svgLabel(text: string): string {
  return shortText(text, 26)
}

export default function ScopeSimulationVisual({ scenario, project, selectedPath, previewActive = false, onSelectPath }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const graphModelRef = useRef<GraphModel | null>(null)
  const selectedRequirementRef = useRef<string[]>([])
  const selectedDeliverableRef = useRef<string[]>([])
  const renderOnceRef = useRef<(() => void) | null>(null)
  const updateGraphRef = useRef<((model: GraphModel) => void) | null>(null)
  const pathRef = useRef(selectedPath)
  const previewRef = useRef(previewActive)
  const selectRef = useRef(onSelectPath)
  const selectedNodeRef = useRef<string | null>(null)
  const graphModel = useMemo(() => buildCounterfactualGraph(scenario, project), [scenario, project.request_text, project.requirements, project.questions, project.brief?.deliverables])
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [graphReady, setGraphReady] = useState(false)
  const [flatView, setFlatView] = useState(false)
  const showFlat = webglUnavailable || flatView

  pathRef.current = selectedPath
  previewRef.current = previewActive
  selectRef.current = onSelectPath
  selectedNodeRef.current = selectedNodeId
  selectedRequirementRef.current = selectedNodeId ? (graphModel.nodes.find((node) => node.id === selectedNodeId)?.requirementIds || []) : []
  selectedDeliverableRef.current = selectedNodeId ? (graphModel.nodes.find((node) => node.id === selectedNodeId)?.deliverableIds || []) : []
  graphModelRef.current = graphModel

  const activeNode = graphModel.nodes.find((node) => node.id === (hoveredNodeId || selectedNodeId))
  const selectedNode = graphModel.nodes.find((node) => node.id === selectedNodeId)
  const selectedRequirementIds = selectedNode?.requirementIds || []
  const selectedDeliverableIds = selectedNode?.deliverableIds || []

  useEffect(() => {
    updateGraphRef.current?.(graphModel)
    setGraphReady(true)
    if (selectedNodeId && !graphModel.nodes.some((node) => node.id === selectedNodeId)) {
      setSelectedNodeId(null)
      setHoveredNodeId(null)
    }
  }, [graphModel])

  useEffect(() => {
    // Reduced-motion mode intentionally has no continuous loop, so state changes
    // explicitly request a single frame to keep branch emphasis and selection current.
    renderOnceRef.current?.()
  }, [selectedPath, selectedNodeId, selectedRequirementIds.join('|'), selectedDeliverableIds.join('|'), previewActive])

  // A single renderer and render loop live for the complete mounted lifetime.
  // Scenario changes rebuild only the disposable graph group inside the scene.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    let contextLost = false
    let disposed = false
    let animationFrame = 0
    let graphGroup = new THREE.Group()
    let graphNodes: Array<{ mesh: THREE.Mesh; data: GraphNode; baseScale: number }> = []
    let graphEdges: Array<{ path: 'a' | 'b'; curve: THREE.CatmullRomCurve3; material: THREE.MeshBasicMaterial }> = []
    let particles: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; path: 'a' | 'b'; offset: number }> = []
    let width = 0
    let height = 0
    let autoYaw = 0
    let userYaw = 0
    let userPitch = 0
    let zoom = 1
    let fitDistance = 12
    let cameraCenterZ = 0
    let pointerX = 0
    let pointerY = 0
    let smoothX = 0
    let smoothY = 0
    let dragging = false
    let dragDistance = 0
    let lastX = 0
    let lastY = 0
    let reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#14283b')
    const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 180)
    const world = new THREE.Group()
    scene.add(world)
    scene.add(new THREE.HemisphereLight('#d9efeb', '#15283a', 1.55))
    const keyLight = new THREE.DirectionalLight('#ffffff', 1.8)
    keyLight.position.set(-5, 7, 7)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight('#8ecfc4', 0.72)
    fillLight.position.set(6, 2, -6)
    scene.add(fillLight)

    try {
      renderer = new THREE.WebGLRenderer({ antialias: window.innerWidth > 720, alpha: false, powerPreference: 'low-power' })
    } catch {
      setWebglUnavailable(true)
      return
    }
    rendererRef.current = renderer
    const mobile = window.matchMedia('(max-width: 720px)').matches
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.domElement.setAttribute('aria-hidden', 'true')
    renderer.domElement.style.position = 'absolute'
    renderer.domElement.style.inset = '0'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)
    setWebglUnavailable(false)

    const fitCamera = () => {
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      const points = graphNodes.map((node) => node.mesh.position).filter((p) => Number.isFinite(p.x + p.y + p.z))
      const bounds = new THREE.Box3().setFromPoints(points)
      const center = points.length ? bounds.getCenter(new THREE.Vector3()) : new THREE.Vector3()
      const size = points.length ? bounds.getSize(new THREE.Vector3()) : new THREE.Vector3(8, 4, 0)
      const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      const distance = Math.max((size.y / 2 + 0.9) / tangent, (size.x / 2 + 0.7) / (tangent * camera.aspect))
      fitDistance = Math.max(7, distance + 1.5)
      cameraCenterZ = center.z
      zoom = fitDistance
      camera.position.set(center.x, center.y, cameraCenterZ + fitDistance)
      camera.lookAt(center.x, center.y, center.z)
    }

    const renderFrame = (now: number) => {
      if (disposed || contextLost || !width || !height) return
      const time = now * 0.00025
      if (!reduceMotion.matches) {
        autoYaw = Math.sin(time * 0.3) * 0.18
        smoothX += (pointerY - smoothX) * 0.035
        smoothY += (pointerX - smoothY) * 0.035
        world.rotation.x = userPitch + smoothX + Math.sin(time * 0.55) * 0.012
        world.rotation.y = userYaw + autoYaw + smoothY + Math.sin(time * 0.4) * 0.025
      } else {
        world.rotation.x = userPitch
        world.rotation.y = userYaw
      }
      const targetPath = pathRef.current
      const selectedId = selectedNodeRef.current
      graphNodes.forEach(({ mesh, data, baseScale }, index) => {
        const highlighted = data.path === 'source' || data.path === targetPath || (selectedId === data.id)
        const related = selectedId ? (
          data.requirementIds.some((id) => selectedRequirementRef.current.includes(id)) ||
          data.deliverableIds.some((id) => selectedDeliverableRef.current.includes(id))
        ) : false
        const pulse = reduceMotion.matches ? 1 : 1 + Math.sin(time * 2.1 + index * 0.62) * 0.035
        const emphasis = highlighted || related
        const targetScale = baseScale * pulse * (emphasis ? 1.08 : 0.83)
        const targetOpacity = emphasis ? 1 : 0.72
        const targetEmissive = emphasis ? (previewRef.current ? 0.22 : 0.12) : 0.025
        const interpolation = reduceMotion.matches ? 1 : 0.14
        mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * interpolation)
        const material = mesh.material as THREE.MeshStandardMaterial
        material.emissiveIntensity += (targetEmissive - material.emissiveIntensity) * interpolation
        material.opacity += (targetOpacity - material.opacity) * interpolation
      })
      graphEdges.forEach(({ path, material }) => {
        const isSelected = path === targetPath
        const targetOpacity = isSelected ? (previewRef.current ? 0.94 : 0.76) : 0.34
        material.opacity = reduceMotion.matches ? targetOpacity : material.opacity + (targetOpacity - material.opacity) * 0.14
      })
      particles.forEach((particle) => {
        const speed = previewRef.current ? 0.12 : 0.085
        const progress = (time * speed + particle.offset) % 1
        particle.mesh.position.copy(particle.curve.getPoint(progress))
        const material = particle.mesh.material as THREE.MeshBasicMaterial
        const targetOpacity = particle.path === targetPath ? 0.95 : 0.2
        material.opacity = reduceMotion.matches ? targetOpacity : material.opacity + (targetOpacity - material.opacity) * 0.14
      })
      camera.position.z += (cameraCenterZ + zoom - camera.position.z) * 0.12
      try {
        renderer.render(scene, camera)
      } catch (error) {
        console.error('3D map failed, showing 2D map', error)
        setWebglUnavailable(true)
      }
    }

    const scheduleFrame = () => {
      if (disposed || contextLost || !width || !height || reduceMotion.matches || animationFrame) return
      animationFrame = window.requestAnimationFrame((now) => {
        animationFrame = 0
        renderFrame(now)
        scheduleFrame()
      })
    }

    const startRendering = () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      animationFrame = 0
      renderFrame(performance.now())
      scheduleFrame()
    }

    const updateGraph = (model: GraphModel) => {
      if (disposed) return
      const nextGroup = new THREE.Group()
      const byId = new Map<string, GraphNode>()
      model.nodes.forEach((node) => byId.set(node.id, node))
      const nodeMeshes: Array<{ mesh: THREE.Mesh; data: GraphNode; baseScale: number }> = []
      const edgeRecords: Array<{ path: 'a' | 'b'; curve: THREE.CatmullRomCurve3; material: THREE.MeshBasicMaterial }> = []
      const movingParticles: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; path: 'a' | 'b'; offset: number }> = []
      const mobileGeometry = window.matchMedia('(max-width: 720px)').matches
      const materialByPath = {
        a: new THREE.MeshBasicMaterial({ color: PATH_COLORS.a, transparent: true, opacity: 0.8 }),
        b: new THREE.MeshBasicMaterial({ color: PATH_COLORS.b, transparent: true, opacity: 0.8 }),
      }

      for (const edge of model.edges) {
        const from = byId.get(edge.from)
        const to = byId.get(edge.to)
        if (!from || !to) continue
        const start = new THREE.Vector3(from.position.x, from.position.y, from.position.z)
        const end = new THREE.Vector3(to.position.x, to.position.y, to.position.z)
        const midpoint = start.clone().lerp(end, 0.5)
        midpoint.z += edge.path === 'a' ? 0.24 : -0.24
        const curve = new THREE.CatmullRomCurve3([start, midpoint, end])
        const geometry = new THREE.TubeGeometry(curve, mobileGeometry ? 10 : 18, 0.012, mobileGeometry ? 3 : 4, false)
        const material = materialByPath[edge.path].clone()
        material.opacity = edge.path === pathRef.current ? 0.76 : 0.3
        const line = new THREE.Mesh(geometry, material)
        nextGroup.add(line)
        edgeRecords.push({ path: edge.path, curve, material })
        const particle = new THREE.Mesh(
          new THREE.SphereGeometry(0.047, mobileGeometry ? 6 : 8, mobileGeometry ? 5 : 6),
          new THREE.MeshBasicMaterial({ color: PATH_COLORS[edge.path], transparent: true, opacity: 0.8 }),
        )
        nextGroup.add(particle)
        movingParticles.push({ mesh: particle, curve, path: edge.path, offset: movingParticles.length * 0.11 })
      }

      materialByPath.a.dispose()
      materialByPath.b.dispose()

      model.nodes.forEach((node) => {
        const geometry = geometryFor(node.kind, node.path, mobileGeometry)
        const color = node.kind === 'root' ? PATH_COLORS.source : PATH_COLORS[node.path]
        const material = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.48,
          metalness: 0.08,
          emissive: new THREE.Color(color),
          emissiveIntensity: 0.005,
          transparent: true,
          opacity: 1,
        })
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.set(node.position.x, node.position.y, node.position.z)
        mesh.userData.graphNodeId = node.id
        nextGroup.add(mesh)
        const baseScale = node.kind === 'root' ? 1.1 : node.kind === 'interpretation' ? 1.02 : 0.88
        mesh.scale.setScalar(baseScale * 0.92)
        nodeMeshes.push({ mesh, data: node, baseScale })
      })

      world.add(nextGroup)
      const previousGroup = graphGroup
      graphGroup = nextGroup
      graphNodes = nodeMeshes
      graphEdges = edgeRecords
      particles = movingParticles
      if (previousGroup.parent) previousGroup.parent.remove(previousGroup)
      disposeGraphGroup(previousGroup)
      fitCamera()
      startRendering()
    }
    updateGraphRef.current = updateGraph
    renderOnceRef.current = () => renderFrame(performance.now())
    updateGraph(graphModel)

    const resize = () => {
      if (disposed) return
      const rect = host.getBoundingClientRect()
      const nextWidth = Math.floor(rect.width)
      const nextHeight = Math.floor(rect.height)
      if (nextWidth <= 0 || nextHeight <= 0) {
        width = 0
        height = 0
        return
      }
      const wasHidden = width === 0 || height === 0
      width = nextWidth
      height = nextHeight
      const isMobile = window.matchMedia('(max-width: 720px)').matches
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.2 : 1.6))
      renderer.setSize(width, height, false)
      fitCamera()
      if (wasHidden || !reduceMotion.matches) startRendering()
      else renderFrame(performance.now())
    }

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const pickNode = (event: PointerEvent): GraphNode | null => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(graphNodes.map((node) => node.mesh), false)[0]
      if (!hit) return null
      const id = hit.object.userData.graphNodeId as string | undefined
      return id ? byGraphId(id) : null
    }
    const byGraphId = (id: string) => graphNodes.find((node) => node.data.id === id)?.data || null

    const onPointerDown = (event: PointerEvent) => {
      if (contextLost || !width || !height) return
      dragging = true
      dragDistance = 0
      lastX = event.clientX
      lastY = event.clientY
      renderer.domElement.setPointerCapture?.(event.pointerId)
    }
    const onPointerMove = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 0.22
      pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 0.16
      if (dragging) {
        const dx = event.clientX - lastX
        const dy = event.clientY - lastY
        dragDistance += Math.abs(dx) + Math.abs(dy)
        userYaw += dx * 0.006
        userPitch = Math.max(-0.58, Math.min(0.58, userPitch + dy * 0.004))
        lastX = event.clientX
        lastY = event.clientY
      } else {
        const picked = pickNode(event)
        setHoveredNodeId((current) => current === picked?.id ? current : picked?.id || null)
        renderer.domElement.style.cursor = picked ? 'pointer' : 'grab'
      }
      if (reduceMotion.matches) renderFrame(performance.now())
    }
    const onPointerUp = (event: PointerEvent) => {
      if (dragging && dragDistance < 7) {
        const node = pickNode(event)
        if (node) {
          setSelectedNodeId(node.id)
          if (node.path === 'a' || node.path === 'b') selectRef.current?.(node.path)
        }
      }
      dragging = false
      if (renderer.domElement.hasPointerCapture?.(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId)
      if (reduceMotion.matches) renderFrame(performance.now())
    }
    const onPointerLeave = () => setHoveredNodeId(null)
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      zoom = THREE.MathUtils.clamp(zoom + event.deltaY * 0.018, fitDistance * 0.78, fitDistance * 1.9)
      if (reduceMotion.matches) renderFrame(performance.now())
    }
    const onDoubleClick = () => {
      userYaw = 0
      userPitch = 0
      autoYaw = 0
      zoom = fitDistance
      if (reduceMotion.matches) renderFrame(performance.now())
    }
    const onContextLost = (event: Event) => {
      event.preventDefault()
      contextLost = true
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      animationFrame = 0
      setWebglUnavailable(true)
    }
    const onContextRestored = () => {
      contextLost = false
      renderer.resetState()
      resize()
      const latestGraph = graphModelRef.current
      if (latestGraph) updateGraphRef.current?.(latestGraph)
      setWebglUnavailable(false)
      startRendering()
    }
    const onMotionPreferenceChange = () => startRendering()

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointercancel', onPointerUp)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false })
    renderer.domElement.addEventListener('dblclick', onDoubleClick)
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false)
    reduceMotion.addEventListener?.('change', onMotionPreferenceChange)
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    resizeObserver?.observe(host)
    window.addEventListener('resize', resize)
    resize()

    return () => {
      disposed = true
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', resize)
      reduceMotion.removeEventListener?.('change', onMotionPreferenceChange)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerUp)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      renderer.domElement.removeEventListener('wheel', onWheel)
      renderer.domElement.removeEventListener('dblclick', onDoubleClick)
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored)
      updateGraphRef.current = null
      renderOnceRef.current = null
      scene.remove(world)
      if (graphGroup.parent) graphGroup.parent.remove(graphGroup)
      disposeGraphGroup(graphGroup)
      scene.traverse((object) => {
        if (object instanceof THREE.Light) {
          // Lights own no GPU geometry or materials.
          object.removeFromParent()
        }
      })
      renderer.renderLists.dispose()
      renderer.dispose()
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      rendererRef.current = null
    }
    // The scene, renderer and animation loop intentionally do not depend on scenario data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectSvgNode = (node: GraphNode) => {
    setSelectedNodeId(node.id)
    if (node.path === 'a' || node.path === 'b') onSelectPath?.(node.path)
  }

  const flatScaleY = Math.min(48, 180 / Math.max(1, ...graphModel.nodes.map((node) => Math.abs(node.position.y))))
  const point2d = (position: Vec3) => ({ x: 550 + position.x * 43, y: 215 - position.y * flatScaleY })
  const nodePositions = new Map(graphModel.nodes.map((node) => [node.id, point2d(node.position)]))

  return (
    <div className="scope-simulation-visual">
      <div className="scope-simulation-meta">
        <div><span className="scope-simulation-kicker">LIVE COUNTERFACTUAL MAP</span><strong>{scenario.title}</strong></div>
        <button type="button" className="scope-simulation-severity" style={{ marginLeft: 'auto', background: 'transparent', cursor: 'pointer' }} onClick={() => setFlatView((value) => !value)}>{flatView ? 'Show 3D' : 'Blank? Show 2D'}</button>
        <span className="scope-simulation-severity">Risk {scenario.severity}/5</span>
      </div>
      <div className="scope-simulation-canvas" ref={hostRef} aria-label="Interactive counterfactual scenario graph" role="group">
        {showFlat && graphReady && (
          <div className="scope-visual-svg-fallback" role="region" aria-label="Interactive branching graph fallback">
            <svg viewBox="0 0 1100 430" role="img" aria-label="Original request branching into alternative A and alternative B, with linked requirements, decisions, deliverables and risks">
              <defs>
                <marker id={`arrow-a-${scenario.id}`} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke={PATH_COLORS.a} strokeWidth="1.2" /></marker>
                <marker id={`arrow-b-${scenario.id}`} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke={PATH_COLORS.b} strokeWidth="1.2" /></marker>
              </defs>
              {graphModel.edges.map((edge) => {
                const from = nodePositions.get(edge.from)
                const to = nodePositions.get(edge.to)
                if (!from || !to) return null
                const midX = (from.x + to.x) / 2
                const relatedSelected = selectedNode && graphModel.nodes.find((node) => node.id === edge.from)?.requirementIds.some((id) => selectedRequirementIds.includes(id))
                const active = edge.path === selectedPath || relatedSelected
                return <path key={edge.id} d={`M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`} className={`scope-svg-edge path-${edge.path} ${active ? 'is-active' : ''}`} markerEnd={`url(#arrow-${edge.path}-${scenario.id})`}><title>{edge.relation}</title></path>
              })}
              {graphModel.nodes.map((node) => {
                const position = nodePositions.get(node.id)
                if (!position) return null
                const active = node.path === selectedPath || node.path === 'source'
                const related = selectedNode && (
                  node.requirementIds.some((id) => selectedRequirementIds.includes(id)) ||
                  node.deliverableIds.some((id) => selectedDeliverableIds.includes(id))
                )
                const selected = selectedNodeId === node.id
                const color = NODE_COLOR[node.kind]
                const title = svgLabel(node.title)
                return <g key={node.id} className={`scope-svg-node node-${node.kind} ${node.path === 'a' ? 'path-a' : node.path === 'b' ? 'path-b' : 'path-source'} ${active || related ? 'is-active' : 'is-muted'} ${selected ? 'is-selected' : ''}`} transform={`translate(${position.x} ${position.y})`} role="button" tabIndex={0} aria-label={`${node.title}. ${node.detail.slice(0, 140)}`} onClick={() => selectSvgNode(node)} onMouseEnter={() => setHoveredNodeId(node.id)} onMouseLeave={() => setHoveredNodeId((current) => current === node.id ? null : current)} onFocus={() => setHoveredNodeId(node.id)} onBlur={() => setHoveredNodeId((current) => current === node.id ? null : current)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectSvgNode(node) } }}>
                  {node.kind === 'root' ? <circle r="18" fill={color} /> : node.path === 'b' ? <polygon points="0,-16 21,0 0,16 -21,0" fill={color} /> : node.kind === 'deliverable' || node.kind === 'requirement' ? <rect x="-22" y="-13" width="44" height="26" rx="6" fill={color} /> : <circle r={node.kind === 'consequence' || node.kind === 'residual' ? 14 : 12} fill={color} />}
                  <circle r="22" className="scope-svg-node-ring" />
                  <text y="34" textAnchor="middle">{title}</text>
                  <title>{node.title}: {node.detail}</title>
                </g>
              })}
              <g className="scope-svg-lane-labels"><text x="24" y="28">ALTERNATIVE A · {shortText(cleanText(scenario.alternative_a, 'Not specified'), 52)}</text><text x="1076" y="405" textAnchor="end">ALTERNATIVE B · {shortText(cleanText(scenario.alternative_b, 'Not specified'), 52)}</text></g>
            </svg>
          </div>
        )}
        {!showFlat && <div className="simulation-float-label simulation-source-label">ORIGINAL REQUEST</div>}
        {!showFlat && <div className="simulation-float-label simulation-path-a">PATH A · {shortText(cleanText(scenario.alternative_a, 'Not specified'), 30)}</div>}
        {!showFlat && <div className="simulation-float-label simulation-path-b">PATH B · {shortText(cleanText(scenario.alternative_b, 'Not specified'), 30)}</div>}
        {activeNode && <div className="scope-node-inspector" aria-live="polite"><div><span>{activeNode.kind.toUpperCase()}</span><button type="button" aria-label="Close node details" onClick={() => { setHoveredNodeId(null); setSelectedNodeId(null) }}>×</button></div><strong>{activeNode.title}</strong><p>{activeNode.detail}</p>{activeNode.requirementIds.length > 0 && <small>Requirements: {activeNode.requirementIds.length}</small>}{activeNode.deliverableIds.length > 0 && <small>Deliverables: {activeNode.deliverableIds.length}</small>}</div>}
      </div>
      <div className="scope-simulation-legend"><span><i className="legend-source" />Original request</span><span><i className="legend-a" />Interpretation A</span><span><i className="legend-b" />Interpretation B</span><span className="scope-simulation-hint">Drag to rotate · scroll to zoom · select a node</span></div>
      <div className="scope-simulation-node-detail"><div><span>SELECTED PATH</span><strong>{selectedPath === 'a' ? 'Alternative A' : 'Alternative B'}</strong></div><p>{selectedPath === 'a' ? cleanText(scenario.alternative_a, 'Alternative A has no description yet.') : cleanText(scenario.alternative_b, 'Alternative B has no description yet.')}</p>{selectedNode && <div className="scope-node-links"><span>{selectedNode.requirementIds.length} linked requirement(s)</span><span>{selectedNode.deliverableIds.length} linked deliverable(s)</span></div>}</div>
    </div>
  )
}
