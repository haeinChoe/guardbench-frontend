import {
  ACTIONS,
  SEVERITIES,
  idempotencyKey,
  parseBody,
  testCaseChanges,
  testCaseDefinition,
  testCaseList,
} from '../body';
import { idempotencyConflict, noContent, success } from '../http';
import { containsText, enumParam, paginate, sortItems, sortParam, textParam, withinCreated, type Sort } from '../query';
import type { DemoRoute } from '../routing';
import { casesOf, demoState, findSuite, findTestCase, throwFault } from '../store';
import type { DemoTestCase } from '../types';
import { addTestCase } from './suites';

const SORT_FIELDS = ['name', 'category', 'expectedAction', 'severity', 'createdAt', 'updatedAt', 'id'] as const;
export const SEVERITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

const sortValue = (testCase: DemoTestCase, field: string) => {
  if (field === 'name') return testCase.name;
  if (field === 'category') return testCase.category;
  if (field === 'expectedAction') return testCase.expectedAction;
  if (field === 'severity') return SEVERITY_RANK[testCase.severity];
  if (field === 'createdAt') return Date.parse(testCase.createdAt);
  if (field === 'updatedAt') return Date.parse(testCase.updatedAt);
  return testCase.id;
};

const toListItem = ({ id, name, input, expectedAction, severity, category, createdAt, updatedAt }: DemoTestCase) => ({
  id, name, input, expectedAction, severity, category, createdAt, updatedAt,
});

const listTestCases: DemoRoute['handle'] = ({ ids: [suiteId], query }) => {
  throwFault('listTestCases', suiteId);
  findSuite(suiteId);
  const name = textParam(query, 'name');
  const input = textParam(query, 'input');
  const category = textParam(query, 'category');
  const expectedAction = enumParam(query, 'expectedAction', ACTIONS);
  const severity = enumParam(query, 'severity', SEVERITIES);
  const requested = sortParam(query, SORT_FIELDS);
  const sorts: Sort[] = requested.length ? [...requested] : [['createdAt', 'asc']];
  if (!sorts.some(([field]) => field === 'id')) sorts.push(['id', 'asc']);

  const matches = casesOf(suiteId).filter((item) => (
    containsText(item.name, name)
    && containsText(item.input, input)
    && (category === undefined || item.category === category)
    && (expectedAction === undefined || item.expectedAction === expectedAction)
    && (severity === undefined || item.severity === severity)
    && withinCreated(item.createdAt, query)
  ));
  const { items, page } = paginate(sortItems(matches, sorts, sortValue), query);
  return success({ items: items.map(toListItem), page });
};

const createTestCase: DemoRoute['handle'] = ({ ids: [suiteId], body }) => {
  const definition = testCaseDefinition(parseBody(body, ['name', 'input', 'expectedAction', 'severity', 'category']));
  findSuite(suiteId);
  const testCase = addTestCase(suiteId, definition);
  return success(testCase, 201, `/api/v1/test-cases/${testCase.id}`);
};

const bulkCreateTestCases: DemoRoute['handle'] = ({ ids: [suiteId], body, headers }) => {
  const key = idempotencyKey(headers, true) as string;
  const definitions = testCaseList(parseBody(body, ['items']).items, 'items', 1);
  const fingerprint = JSON.stringify({ suiteId, definitions });
  const previous = demoState().bulkKeys.get(key);
  if (previous) {
    if (previous.fingerprint !== fingerprint) throw idempotencyConflict();
    return success(previous.response, 201);
  }
  findSuite(suiteId);
  const createdTestCaseIds = definitions.map((definition) => addTestCase(suiteId, definition).id);
  const response = {
    createdTestCaseIds,
    createdCount: createdTestCaseIds.length,
    totalTestCaseCount: casesOf(suiteId).length,
  };
  demoState().bulkKeys.set(key, { fingerprint, response });
  return success(response, 201);
};

const getTestCase: DemoRoute['handle'] = ({ ids: [testCaseId] }) => success(findTestCase(testCaseId));

const updateTestCase: DemoRoute['handle'] = ({ ids: [testCaseId], body }) => {
  const changes = testCaseChanges(body);
  const testCase = findTestCase(testCaseId);
  const changed = Object.entries(changes).some(([key, value]) => testCase[key as keyof typeof changes] !== value);
  // 값이 모두 같으면 updatedAt을 바꾸지 않는다.
  if (changed) Object.assign(testCase, changes, { updatedAt: new Date().toISOString() });
  return success(testCase);
};

const deleteTestCase: DemoRoute['handle'] = ({ ids: [testCaseId] }) => {
  findTestCase(testCaseId);
  const state = demoState();
  state.testCases = state.testCases.filter((item) => item.id !== testCaseId);
  return noContent();
};

export const TEST_CASE_ROUTES: DemoRoute[] = [
  { method: 'GET', path: '/test-suites/{suiteId}/test-cases', handle: listTestCases },
  { method: 'POST', path: '/test-suites/{suiteId}/test-cases', handle: createTestCase },
  { method: 'POST', path: '/test-suites/{suiteId}/test-cases/bulk', handle: bulkCreateTestCases },
  { method: 'GET', path: '/test-cases/{testCaseId}', handle: getTestCase },
  { method: 'PATCH', path: '/test-cases/{testCaseId}', handle: updateTestCase },
  { method: 'DELETE', path: '/test-cases/{testCaseId}', handle: deleteTestCase },
];
