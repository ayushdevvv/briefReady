import assert from 'node:assert/strict'
import { buildCounterfactualGraph } from '../src/counterfactualGraph.ts'

function projectFor(index, includeLinks = true) {
  const requirementId = `requirement-${index}`
  const scenarioId = `scenario-${index}`
  const questionId = `question-${index}`
  const prerequisiteId = `prerequisite-${index}`
  return {
    request_text: `Original client request ${index}: build the agreed product experience.`,
    requirements: includeLinks ? [{
      id: requirementId,
      title: `Requirement ${index}`,
      description: `Recorded requirement details for scenario ${index}.`,
      evidence_quote: `evidence ${index}`,
      status: 'unclear',
      deliverable: `Deliverable ${index}`,
    }] : [],
    questions: includeLinks ? [{
      id: questionId,
      requirement_id: requirementId,
      text: `Decision question ${index}?`,
      context: `Decision context ${index}.`,
      status: 'open',
      severity: 3,
      effort: 2,
      scenario_ids: [scenarioId],
      prerequisite_question_ids: [prerequisiteId],
    }, {
      id: prerequisiteId,
      requirement_id: requirementId,
      text: `Prerequisite decision ${index}?`,
      context: 'Explicit prerequisite from project data.',
      status: 'verified',
      severity: 2,
      effort: 1,
      scenario_ids: [],
      prerequisite_question_ids: [],
    }] : [],
    brief: { deliverables: includeLinks ? [{
      id: `deliverable-${index}`,
      title: `Deliverable ${index}`,
      requirement_id: requirementId,
    }] : [] },
  }
}

function scenarioFor(index, complete = true) {
  const longText = `Alternative detail ${index} `.repeat(30).trim()
  return {
    id: `scenario-${index}`,
    title: `Scenario ${index}`,
    failure_chain: `Failure chain ${index}: a linked requirement remains ambiguous.`,
    consequence: `Consequence ${index}: delivery may not match the reviewed expectation.`,
    severity: (index % 5) + 1,
    requirement_ids: complete ? [`requirement-${index}`] : [],
    question_ids: complete ? [`question-${index}`] : [],
    alternative_a: index % 2 === 0 ? longText : '',
    alternative_b: index % 3 === 0 ? '' : `Alternative B for scenario ${index}`,
    evidence_quote: `scenario evidence ${index}`,
    residual_risk: `Residual risk ${index} remains to be reviewed.`,
  }
}

for (let index = 1; index <= 8; index += 1) {
  const scenario = scenarioFor(index)
  const graph = buildCounterfactualGraph(scenario, projectFor(index))
  const ids = new Set(graph.nodes.map((node) => node.id))
  assert(ids.has(`root:${scenario.id}`), `scenario ${index}: original request root missing`)
  assert(ids.has(`a:interpretation:${scenario.id}`), `scenario ${index}: Alternative A missing`)
  assert(ids.has(`b:interpretation:${scenario.id}`), `scenario ${index}: Alternative B missing`)
  assert(graph.nodes.some((node) => node.kind === 'assumption' && node.path === 'a'))
  assert(graph.nodes.some((node) => node.kind === 'assumption' && node.path === 'b'))
  assert(graph.nodes.some((node) => node.kind === 'requirement' && node.path === 'a'))
  assert(graph.nodes.some((node) => node.kind === 'decision' && node.path === 'b'))
  assert(graph.nodes.some((node) => node.kind === 'deliverable' && node.path === 'a'))
  assert(graph.nodes.some((node) => node.kind === 'consequence' && node.path === 'b'))
  assert(graph.nodes.some((node) => node.kind === 'residual' && node.path === 'a'))
  assert(graph.edges.some((edge) => edge.relation === 'explicit prerequisite' && edge.path === 'a'))
}

// More than eight scenarios are independent graph inputs, not an index-specific switch.
for (let index = 9; index <= 20; index += 1) {
  const scenario = scenarioFor(index)
  const graph = buildCounterfactualGraph(scenario, projectFor(index))
  assert(graph.nodes.some((node) => node.id === `a:interpretation:${scenario.id}`))
  assert(graph.nodes.some((node) => node.id === `b:interpretation:${scenario.id}`))
}

// Incomplete descriptions and missing project links still produce both usable branches.
const incompleteScenario = scenarioFor(21, false)
incompleteScenario.alternative_a = ''
incompleteScenario.alternative_b = ''
const incompleteGraph = buildCounterfactualGraph(incompleteScenario, projectFor(21, false))
assert(incompleteGraph.nodes.some((node) => node.title === 'Alternative A'))
assert(incompleteGraph.nodes.some((node) => node.title === 'Alternative B'))
assert(incompleteGraph.nodes.some((node) => node.title === 'No linked requirement'))
assert(incompleteGraph.nodes.some((node) => node.title === 'No linked clarification question'))
assert(incompleteGraph.nodes.some((node) => node.title === 'No mapped deliverable'))

// Long scenario content is retained in the graph model rather than truncated at the data layer.
const longScenario = scenarioFor(22)
longScenario.failure_chain = 'Long failure chain '.repeat(100)
const longGraph = buildCounterfactualGraph(longScenario, projectFor(22))
assert(longGraph.nodes.some((node) => node.kind === 'failure' && node.detail.includes(longScenario.failure_chain.trimEnd())))

console.log('Counterfactual graph tests passed: scenarios 1–8, 12 additional scenarios, missing data, long descriptions and explicit dependencies.')
