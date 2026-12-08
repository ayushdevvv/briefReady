import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Scenario } from './types'

type Props = {
  scenario: Scenario
  selectedPath: 'a' | 'b'
  previewActive?: boolean
  onSelectPath?: (path: 'a' | 'b') => void
}

export default function ScopeSimulationVisual({ scenario, selectedPath, previewActive = false, onSelectPath }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  const pathRef = useRef(selectedPath)
  const previewRef = useRef(previewActive)
  const selectRef = useRef(onSelectPath)
  selectRef.current = onSelectPath

  useEffect(() => { pathRef.current = selectedPath }, [selectedPath])
  useEffect(() => { previewRef.current = previewActive }, [previewActive])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    setWebglUnavailable(false)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#14283b')
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 2.0, 12.5)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
    } catch {
      setWebglUnavailable(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    host.appendChild(renderer.domElement)

    const world = new THREE.Group()
    scene.add(world)

    scene.add(new THREE.HemisphereLight('#d9f1f0', '#17283b', 2.1))
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.4)
    keyLight.position.set(-4, 7, 8)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight('#8acdc2', 1.15)
    fillLight.position.set(6, 2, -5)
    scene.add(fillLight)

    const floor = new THREE.GridHelper(18, 28, '#426070', '#2b4558')
    floor.position.y = -2.75
    floor.material.transparent = true
    floor.material.opacity = 0.34
    world.add(floor)

    const nodeGeometry = new THREE.IcosahedronGeometry(0.25, 2)
    const centralGeometry = new THREE.IcosahedronGeometry(0.39, 2)
    const nodes: Array<{ mesh: THREE.Mesh; path: 'a' | 'b' | 'source'; base: number }> = []
    const curves: Array<{ curve: THREE.CatmullRomCurve3; path: 'a' | 'b'; line: THREE.Mesh }> = []
    const movingParticles: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; path: 'a' | 'b'; offset: number }> = []

    const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const source = point(0, -0.12, 0)
    const a1 = point(-2.8, 1.25, 0.15)
    const b1 = point(2.8, 1.25, 0.15)
    const a2 = point(-4.35, 2.12, -0.15)
    const a3 = point(-1.7, 2.35, 0.55)
    const b2 = point(1.7, 2.35, 0.55)
    const b3 = point(4.35, 2.12, -0.15)

    const addNode = (position: THREE.Vector3, path: 'a' | 'b' | 'source', central = false) => {
      const material = new THREE.MeshStandardMaterial({
        color: path === 'source' ? '#f1f4ef' : path === 'a' ? '#69c7b5' : '#a99ad6',
        roughness: 0.4,
        metalness: 0.16,
      })
      const mesh = new THREE.Mesh(central ? centralGeometry : nodeGeometry, material)
      mesh.position.copy(position)
      world.add(mesh)
      nodes.push({ mesh, path, base: central ? 1.16 : 0.8 })
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(central ? 0.62 : 0.39, 0.012, 6, 56),
        new THREE.MeshBasicMaterial({ color: path === 'b' ? '#aa9bd2' : '#62c6b5', transparent: true, opacity: central ? 0.72 : 0.45 }),
      )
      ring.position.copy(position)
      ring.rotation.x = Math.PI / 2.2
      world.add(ring)
      return mesh
    }

    const addCurve = (points: THREE.Vector3[], path: 'a' | 'b') => {
      const curve = new THREE.CatmullRomCurve3(points)
      const geometry = new THREE.TubeGeometry(curve, 48, 0.018, 6, false)
      const material = new THREE.MeshStandardMaterial({ color: path === 'a' ? '#4eae9e' : '#8b7dbb', roughness: 0.7, metalness: 0.05, transparent: true, opacity: 0.72 })
      const line = new THREE.Mesh(geometry, material)
      world.add(line)
      curves.push({ curve, path, line })
      return curve
    }

    addNode(source, 'source', true)
    addNode(a1, 'a')
    addNode(b1, 'b')
    addNode(a2, 'a')
    addNode(a3, 'a')
    addNode(b2, 'b')
    addNode(b3, 'b')

    const paths = [
      { curve: addCurve([source, point(-1.2, 0.45, 0.1), a1], 'a'), path: 'a' as const },
      { curve: addCurve([a1, point(-3.7, 1.78, 0), a2], 'a'), path: 'a' as const },
      { curve: addCurve([a1, point(-2.1, 1.85, 0.35), a3], 'a'), path: 'a' as const },
      { curve: addCurve([source, point(1.2, 0.45, 0.1), b1], 'b'), path: 'b' as const },
      { curve: addCurve([b1, point(2.1, 1.85, 0.35), b2], 'b'), path: 'b' as const },
      { curve: addCurve([b1, point(3.7, 1.78, 0), b3], 'b'), path: 'b' as const },
    ]

    const particleGeometry = new THREE.SphereGeometry(0.065, 12, 12)
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i]
      const particle = new THREE.Mesh(
        particleGeometry,
        new THREE.MeshBasicMaterial({ color: path.path === 'a' ? '#c4f4e9' : '#ded5ff' }),
      )
      world.add(particle)
      movingParticles.push({ mesh: particle, curve: path.curve, path: path.path, offset: i * 0.17 })
    }

    const centerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.008, 5, 90),
      new THREE.MeshBasicMaterial({ color: '#c7d7d5', transparent: true, opacity: 0.36 }),
    )
    centerRing.position.copy(source)
    centerRing.rotation.x = Math.PI / 2.1
    world.add(centerRing)

    let animationFrame = 0
    let pointerX = 0
    let pointerY = 0
    let currentX = 0
    let currentY = 0
    let isDisposed = false
    const start = performance.now()
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const resize = () => {
      if (!host || isDisposed) return
      const width = Math.max(host.clientWidth, 1)
      const height = Math.max(host.clientHeight, 1)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    resizeObserver?.observe(host)
    window.addEventListener('resize', resize)
    resize()

    // Orbit / zoom / pick interactions
    let yaw = 0, pitch = 0, zoom = 12.5
    let dragging = false, moved = 0, lastX = 0, lastY = 0
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const pickable = () => nodes.filter((n) => n.path !== 'source').map((n) => n.mesh)
    const pick = (event: PointerEvent | MouseEvent) => {
      const b = renderer.domElement.getBoundingClientRect()
      ndc.set(((event.clientX - b.left) / b.width) * 2 - 1, -((event.clientY - b.top) / b.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObjects(pickable(), false)[0]
      return hit ? nodes.find((n) => n.mesh === hit.object) : undefined
    }
    const onPointerDown = (event: PointerEvent) => { dragging = true; moved = 0; lastX = event.clientX; lastY = event.clientY; host.setPointerCapture?.(event.pointerId) }
    const onPointerMove = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect()
      pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 0.3
      pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 0.18
      if (dragging) {
        const dx = event.clientX - lastX, dy = event.clientY - lastY
        moved += Math.abs(dx) + Math.abs(dy)
        yaw += dx * 0.008
        pitch = Math.max(-0.6, Math.min(0.8, pitch + dy * 0.006))
        lastX = event.clientX; lastY = event.clientY
      } else {
        host.style.cursor = pick(event) ? 'pointer' : 'grab'
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      if (dragging && moved < 6) { const node = pick(event); if (node && node.path !== 'source') selectRef.current?.(node.path) }
      dragging = false
      host.releasePointerCapture?.(event.pointerId)
    }
    const onWheel = (event: WheelEvent) => { event.preventDefault(); zoom = Math.max(7, Math.min(18, zoom + event.deltaY * 0.01)) }
    const onDouble = () => { yaw = 0; pitch = 0; zoom = 12.5 }
    host.addEventListener('pointerdown', onPointerDown)
    host.addEventListener('pointermove', onPointerMove)
    host.addEventListener('pointerup', onPointerUp)
    host.addEventListener('pointercancel', onPointerUp)
    host.addEventListener('wheel', onWheel, { passive: false })
    host.addEventListener('dblclick', onDouble)

    const tick = (now: number) => {
      const t = reduceMotion ? 0 : (now - start) / 1000
      const selected = pathRef.current
      const preview = previewRef.current
      currentX += (pointerY - currentX) * 0.035
      currentY += (pointerX - currentY) * 0.035
      world.rotation.x = pitch + currentX + Math.sin(t * 0.22) * 0.018
      world.rotation.y = yaw + currentY + Math.sin(t * 0.16) * 0.055
      camera.position.z += (zoom - camera.position.z) * 0.12
      camera.lookAt(0, 0.9, 0)
      world.position.y = Math.sin(t * 0.55) * 0.045

      nodes.forEach((node, index) => {
        const emphasis = node.path === 'source' || node.path === selected
        const pulse = 1 + Math.sin(t * 1.25 + index * 0.7) * 0.045
        const target = node.base * pulse * (emphasis ? 1 : 0.72)
        node.mesh.scale.setScalar(target)
        const material = node.mesh.material as THREE.MeshStandardMaterial
        material.opacity = emphasis ? 1 : 0.68
        material.transparent = true
      })
      curves.forEach(({ path, line }) => {
        const material = line.material as THREE.MeshStandardMaterial
        material.opacity = path === selected ? (preview ? 1 : 0.92) : 0.22
        material.emissive.set(path === selected ? '#174e48' : '#000000')
        material.emissiveIntensity = preview && path === selected ? 0.28 : 0.05
      })
      movingParticles.forEach((particle) => {
        const speed = preview ? 0.25 : 0.18
        const progress = (t * speed + particle.offset) % 1
        particle.mesh.position.copy(particle.curve.getPoint(progress))
        particle.mesh.visible = true
        const material = particle.mesh.material as THREE.MeshBasicMaterial
        material.opacity = particle.path === selected ? 1 : 0.18
        material.transparent = true
      })
      renderer.render(scene, camera)
      animationFrame = requestAnimationFrame(tick)
    }
    animationFrame = requestAnimationFrame(tick)

    return () => {
      isDisposed = true
      cancelAnimationFrame(animationFrame)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', resize)
      host.removeEventListener('pointerdown', onPointerDown)
      host.removeEventListener('pointermove', onPointerMove)
      host.removeEventListener('pointerup', onPointerUp)
      host.removeEventListener('pointercancel', onPointerUp)
      host.removeEventListener('wheel', onWheel)
      host.removeEventListener('dblclick', onDouble)
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (mesh.geometry) mesh.geometry.dispose()
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          materials.forEach((material) => material.dispose())
        }
      })
      renderer.dispose()
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
    }
  }, [scenario.id])

  return (
    <div className="scope-simulation-visual">
      <div className="scope-simulation-meta">
        <div><span className="scope-simulation-kicker">LIVE COUNTERFACTUAL MAP</span><strong>{scenario.title}</strong></div>
        <span className="scope-simulation-severity">Risk {scenario.severity}/5</span>
      </div>
      <div className="scope-simulation-canvas" ref={hostRef} aria-label="Animated three dimensional scope impact simulation" role="img">
        {webglUnavailable && <div className="scope-visual-fallback"><strong>3D preview unavailable</strong><span>Your browser or device does not currently support WebGL. The scenario comparison remains available below.</span></div>}
        <div className="simulation-float-label simulation-source-label">ORIGINAL REQUEST</div>
        <div className="simulation-float-label simulation-path-a">PATH A · {scenario.alternative_a.split('.')[0].slice(0, 26)}</div>
        <div className="simulation-float-label simulation-path-b">PATH B · {scenario.alternative_b.split('.')[0].slice(0, 26)}</div>
      </div>
      <div className="scope-simulation-legend"><span><i className="legend-source" />Original request</span><span><i className="legend-a" />Interpretation A</span><span><i className="legend-b" />Interpretation B</span><span className="scope-simulation-hint">Drag · scroll · click a node</span></div>
    </div>
  )
}
