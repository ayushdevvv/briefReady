import type { ProjectState, Scenario } from './types'

export type PathKey = 'a' | 'b' | 'source'
export type NodeKind = 'root' | 'interpretation' | 'assumption' | 'failure' | 'requirement' | 'decision' | 'deliverable' | 'consequence' | 'residual'
export type Vec3 = { x: number; y: number; z: number }

export type GraphNode = {
  id: string
  title: string
  detail: string
  kind: NodeKind
  path: PathKey
  position: Vec3
  requirementIds: string[]
  deliverableIds: string[]
}

export type GraphEdge = {
  id: string
  from: string
  to: string
  path: 'a' | 'b'
  relation: string
}

export type GraphModel = { nodes: GraphNode[]; edges: GraphEdge[] }



export function cleanText(value: string | undefined | null, fallback: string): string {
  const text = (value || '').trim()
  return text || fallback
}

export function shortText(value: string, max = 44): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > max ? `${normalized.slice(0, max - 1)}…` : normalized
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))]
}

function lanePositions(count: number, lane: number): number[] {
  const spacing = count > 7 ? 0.52 : 0.68
  return Array.from({ length: count }, (_, index) => lane + (index - (count - 1) / 2) * spacing)
}

export function buildCounterfactualGraph(scenario: Scenario, project: ProjectState): GraphModel {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const addNode = (node: GraphNode) => { nodes.push(node); return node.id }
  const addEdge = (from: string, to: string, path: 'a' | 'b', relation: string) => {
    if (!nodes.some((node) => node.id === from) || !nodes.some((node) => node.id === to)) return
    const id = `${path}:${from}->${to}:${relation}`
    if (!edges.some((edge) => edge.id === id)) edges.push({ id, from, to, path, relation })
  }

  const rootId = `root:${scenario.id}`
  addNode({
    id: rootId,
    title: 'Original client request',
    detail: cleanText(project.request_text, 'The original request text is not available in this project snapshot.'),
    kind: 'root', path: 'source', position: { x: 0, y: 0, z: 0 },
    requirementIds: [], deliverableIds: [],
  })

  const requirementIds = unique([
    ...scenario.requirement_ids,
    ...project.questions.filter((question) => scenario.question_ids.includes(question.id) || question.scenario_ids?.includes(scenario.id)).map((question) => question.requirement_id || ''),
  ])
  const requirements = project.requirements.filter((requirement) => requirementIds.includes(requirement.id))
  const linkedQuestions = project.questions.filter((question) =>
    scenario.question_ids.includes(question.id) || question.scenario_ids?.includes(scenario.id) || requirementIds.includes(question.requirement_id || '')
  )
  const questionsById = new Map(project.questions.map((question) => [question.id, question]))
  const expandedQuestionIds = new Set(linkedQuestions.map((question) => question.id))
  linkedQuestions.forEach((question) => {
    question.prerequisite_question_ids.forEach((id) => { if (questionsById.has(id)) expandedQuestionIds.add(id) })
  })
  const questions = project.questions.filter((question) => expandedQuestionIds.has(question.id))

  const deliverableById = new Map<string, { id: string; title: string; requirementId?: string }>()
  for (const deliverable of project.brief?.deliverables || []) {
    if (deliverable.requirement_id && requirementIds.includes(deliverable.requirement_id)) {
      deliverableById.set(deliverable.id, { id: deliverable.id, title: deliverable.title, requirementId: deliverable.requirement_id })
    }
  }
  for (const requirement of requirements) {
    if (!requirement.deliverable) continue
    const alreadyMapped = [...deliverableById.values()].some((item) => item.requirementId === requirement.id || item.title === requirement.deliverable)
    if (!alreadyMapped) {
      const id = `requirement-deliverable:${requirement.id}`
      deliverableById.set(id, { id, title: requirement.deliverable, requirementId: requirement.id })
    }
  }
  const deliverables = [...deliverableById.values()]

  const branches: Array<{ path: 'a' | 'b'; sign: -1 | 1; lane: number; alternative: string }> = [
    { path: 'a', sign: -1, lane: 1.35, alternative: cleanText(scenario.alternative_a, 'Alternative A is not yet specified.') },
    { path: 'b', sign: 1, lane: -1.35, alternative: cleanText(scenario.alternative_b, 'Alternative B is not yet specified.') },
  ]

  for (const branch of branches) {
    const { path, sign, lane, alternative } = branch
    const point = (stage: number, y = lane): Vec3 => ({ x: sign * (1.55 + stage * 1.28), y, z: stage % 2 === 0 ? 0.12 : -0.12 })
    const branchId = `${path}:interpretation:${scenario.id}`
    const assumptionId = `${path}:assumption:${scenario.id}`
    const failureId = `${path}:failure:${scenario.id}`
    const consequenceId = `${path}:consequence:${scenario.id}`
    const residualId = `${path}:residual:${scenario.id}`

    addNode({ id: branchId, title: `Alternative ${path.toUpperCase()}`, detail: alternative, kind: 'interpretation', path, position: point(0), requirementIds, deliverableIds: deliverables.map((item) => item.id) })
    addNode({
      id: assumptionId, title: 'Working assumption',
      detail: `This branch assumes: ${alternative}\nThis is derived from the alternative description only; it is not a separately verified client decision.`,
      kind: 'assumption', path, position: point(1, lane + (path === 'a' ? 0.48 : -0.48)), requirementIds, deliverableIds: deliverables.map((item) => item.id),
    })
    addNode({
      id: failureId, title: 'Potential failure chain',
      detail: `${cleanText(scenario.failure_chain, 'The scenario does not contain a detailed failure chain yet.')}\nScenario evidence: ${scenario.evidence_quote || 'No exact evidence quote recorded.'}\nThe source scenario does not assign this chain exclusively to A or B.`,
      kind: 'failure', path, position: point(2), requirementIds, deliverableIds: deliverables.map((item) => item.id),
    })
    addEdge(rootId, branchId, path, 'counterfactual interpretation')
    addEdge(branchId, assumptionId, path, 'interpretation assumption')
    addEdge(assumptionId, failureId, path, 'possible failure chain')

    const reqIdsForBranch: string[] = []
    const reqRows = requirements.length ? requirements : [null]
    const reqYs = lanePositions(reqRows.length, lane)
    reqRows.forEach((requirement, index) => {
      const id = `${path}:requirement:${requirement?.id || 'not-linked'}`
      reqIdsForBranch.push(id)
      addNode({
        id,
        title: requirement?.title || 'No linked requirement',
        detail: requirement ? `${requirement.description || 'No additional description recorded.'}\nEvidence: ${requirement.evidence_quote || 'No exact source phrase recorded.'}\nStatus: ${requirement.status.replaceAll('_', ' ')}` : 'The scenario has no requirement_ids in the saved project data. This placeholder indicates missing linkage rather than an inferred requirement.',
        kind: 'requirement', path, position: point(3, reqYs[index]),
        requirementIds: requirement ? [requirement.id] : [], deliverableIds: [],
      })
      addEdge(failureId, id, path, requirement ? 'scenario links requirement' : 'requirement linkage missing')
    })

    const questionRows = questions.length ? questions : [null]
    const questionYs = lanePositions(questionRows.length, lane)
    const questionNodeIds = new Map<string, string>()
    questionRows.forEach((question, index) => {
      const id = `${path}:decision:${question?.id || 'not-linked'}`
      if (question) questionNodeIds.set(question.id, id)
      const relatedReqIds = question?.requirement_id ? [question.requirement_id] : []
      const relatedDeliverableIds = deliverables.filter((item) => item.requirementId && relatedReqIds.includes(item.requirementId)).map((item) => item.id)
      addNode({
        id,
        title: question?.text || 'No linked clarification question',
        detail: question ? `${question.context || 'No additional decision context recorded.'}\nStatus: ${question.status.replaceAll('_', ' ')}\nSeverity: ${question.severity}/5 · Answer effort: ${question.effort}/5` : 'No question_ids or related question records are available for this scenario.',
        kind: 'decision', path, position: point(4, questionYs[index]),
        requirementIds: relatedReqIds, deliverableIds: relatedDeliverableIds,
      })
      if (question?.requirement_id) {
        const matchingRequirement = requirements.find((item) => item.id === question.requirement_id)
        const reqNode = matchingRequirement ? `${path}:requirement:${matchingRequirement.id}` : ''
        if (reqNode) addEdge(reqNode, id, path, 'requirement decision link')
        else addEdge(failureId, id, path, 'scenario links decision')
      } else {
        addEdge(failureId, id, path, question ? 'scenario links decision' : 'decision linkage missing')
      }
    })

    // Only explicit prerequisite_question_ids create dependency edges.
    for (const question of questions) {
      const toId = questionNodeIds.get(question.id)
      if (!toId) continue
      for (const prerequisiteId of question.prerequisite_question_ids) {
        const fromId = questionNodeIds.get(prerequisiteId)
        if (fromId) addEdge(fromId, toId, path, 'explicit prerequisite')
      }
    }

    const deliverableRows = deliverables.length ? deliverables : [null]
    const deliverableYs = lanePositions(deliverableRows.length, lane)
    deliverableRows.forEach((deliverable, index) => {
      const id = `${path}:deliverable:${deliverable?.id || 'not-mapped'}`
      const linkedReqIds = deliverable?.requirementId ? [deliverable.requirementId] : []
      addNode({
        id,
        title: deliverable?.title || 'No mapped deliverable',
        detail: deliverable ? `Project deliverable from the current brief. ${deliverable.requirementId ? 'Linked to requirement ' + deliverable.requirementId + '.' : 'No requirement link is stored.'}` : 'No deliverable record or requirement deliverable label is available. This placeholder makes the missing project data visible without inventing an output.',
        kind: 'deliverable', path, position: point(5, deliverableYs[index]),
        requirementIds: linkedReqIds, deliverableIds: deliverable ? [deliverable.id] : [],
      })
      if (deliverable?.requirementId) {
        const reqNode = `${path}:requirement:${deliverable.requirementId}`
        if (nodes.some((node) => node.id === reqNode)) addEdge(reqNode, id, path, 'requirement deliverable mapping')
      }
    })

    addNode({
      id: consequenceId, title: 'Potential failure consequence',
      detail: `${cleanText(scenario.consequence, 'No potential consequence detail has been recorded for this scenario.')}\nScenario-level consequence; no branch-specific impact is stored.`,
      kind: 'consequence', path, position: point(6), requirementIds, deliverableIds: deliverables.map((item) => item.id),
    })
    addNode({
      id: residualId, title: 'Residual risk',
      detail: `${cleanText(scenario.residual_risk, 'Residual risk has not been documented for this scenario.')}\nResidual risk is recorded at scenario level, not separately by branch.`,
      kind: 'residual', path, position: point(7, lane + (path === 'a' ? -0.42 : 0.42)), requirementIds, deliverableIds: deliverables.map((item) => item.id),
    })
    if (questions.length) {
      questions.forEach((question) => {
        const qNode = questionNodeIds.get(question.id)
        if (qNode && (scenario.question_ids.includes(question.id) || question.scenario_ids?.includes(scenario.id))) {
          addEdge(qNode, consequenceId, path, 'scenario decision consequence')
        }
      })
    } else if (deliverables.length) {
      // The scenario itself is linked to these requirements; the edge labels do not
      // claim a requirement-specific impact relationship that is not stored.
      addEdge(failureId, consequenceId, path, 'scenario consequence')
    }
    if (questions.length) addEdge(failureId, consequenceId, path, 'scenario consequence')
    else if (!requirements.length) addEdge(failureId, consequenceId, path, 'scenario consequence')
    addEdge(consequenceId, residualId, path, 'remaining risk')
  }

  return { nodes, edges }
}

