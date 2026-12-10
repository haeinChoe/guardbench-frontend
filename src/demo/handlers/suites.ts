import { optionalDescription, parseBody, requiredText, testCaseList } from '../body';
import { noContent, success, validationError } from '../http';
import { containsText, countParam, paginate, sortItems, sortParam, textParam, withinCreated, type Sort } from '../query';
import type { DemoRoute } from '../routing';
import { casesOf, demoState, findSuite, nextId } from '../store';
import type { DemoSuite, DemoTestCase, DemoTestCaseDefinition } from '../types';

const SORT_FIELDS = ['name', 'createdAt', 'updatedAt', 'testCaseCount', 'id'] as const;

const toSummary = (suite: DemoSuite) => ({ ...suite, testCaseCount: casesOf(suite.id).length });

type SuiteSummary = ReturnType<typeof toSummary>;

const sortValue = (suite: SuiteSummary, field: string) => {
  if (field === 'name') return suite.name;
  if (field === 'createdAt') return Date.parse(suite.createdAt);
  if (field === 'updatedAt') return Date.parse(suite.updatedAt);
  return field === 'testCaseCount' ? suite.testCaseCount : suite.id;
};

export const addTestCase = (testSuiteId: number, definition: DemoTestCaseDefinition): DemoTestCase => {
  const now = new Date().toISOString();
  const testCase = { id: nextId(), testSuiteId, ...definition, createdAt: now, updatedAt: now };
  demoState().testCases.push(testCase);
  return testCase;
};

const listSuites: DemoRoute['handle'] = ({ query }) => {
  const name = textParam(query, 'name');
  const min = countParam(query, 'minTestCaseCount');
  const max = countParam(query, 'maxTestCaseCount');
  const requested = sortParam(query, SORT_FIELDS);
  const sorts: Sort[] = requested.length ? [...requested] : [['updatedAt', 'desc']];
  if (!sorts.some(([field]) => field === 'id')) sorts.push(['id', 'desc']);

  const matches = demoState().suites.map(toSummary).filter((suite) => (
    containsText(suite.name, name)
    && withinCreated(suite.createdAt, query)
    && (min === undefined || suite.testCaseCount >= min)
    && (max === undefined || suite.testCaseCount <= max)
  ));
  return success(paginate(sortItems(matches, sorts, sortValue), query));
};

const createSuite: DemoRoute['handle'] = ({ body }) => {
  const request = parseBody(body, ['name', 'description', 'testCases']);
  const name = requiredText(request.name, 'name');
  const description = optionalDescription(request.description);
  // 하나라도 유효하지 않으면 아무것도 만들지 않는다.
  const definitions = request.testCases == null ? [] : testCaseList(request.testCases, 'testCases', 0);

  const now = new Date().toISOString();
  const suite = { id: nextId(), name, description, createdAt: now, updatedAt: now };
  demoState().suites.push(suite);
  definitions.forEach((definition) => addTestCase(suite.id, definition));
  return success(toSummary(suite), 201, `/api/v1/test-suites/${suite.id}`);
};

const getSuite: DemoRoute['handle'] = ({ ids: [suiteId] }) => success(toSummary(findSuite(suiteId)));

const updateSuite: DemoRoute['handle'] = ({ ids: [suiteId], body }) => {
  const request = parseBody(body, ['name', 'description']);
  if (Object.keys(request).length === 0) throw validationError('body', '수정할 필드가 필요합니다.');
  const name = 'name' in request ? requiredText(request.name, 'name') : undefined;
  const description = 'description' in request ? optionalDescription(request.description) : undefined;

  const suite = findSuite(suiteId);
  if (name !== undefined) suite.name = name;
  if (description !== undefined) suite.description = description;
  suite.updatedAt = new Date().toISOString();
  return success(toSummary(suite));
};

/** 소속 TestCase는 함께 지우고, 과거 Run과 결과는 남긴다. */
const deleteSuite: DemoRoute['handle'] = ({ ids: [suiteId] }) => {
  findSuite(suiteId);
  const state = demoState();
  state.suites = state.suites.filter((item) => item.id !== suiteId);
  state.testCases = state.testCases.filter((item) => item.testSuiteId !== suiteId);
  return noContent();
};

export const SUITE_ROUTES: DemoRoute[] = [
  { method: 'GET', path: '/test-suites', handle: listSuites },
  { method: 'POST', path: '/test-suites', handle: createSuite },
  { method: 'GET', path: '/test-suites/{suiteId}', handle: getSuite },
  { method: 'PATCH', path: '/test-suites/{suiteId}', handle: updateSuite },
  { method: 'DELETE', path: '/test-suites/{suiteId}', handle: deleteSuite },
];
