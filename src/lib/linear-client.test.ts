import { jest, describe, test, expect, beforeEach } from '@jest/globals';
import type { LinearLabel } from '../types.js';

interface GraphQLRequest {
  query: string;
  variables: { labelId?: string; labelIds?: string[] };
}

const mockFetch = jest.fn<(url: string, init: { body: string }) => Promise<unknown>>();

jest.unstable_mockModule('node-fetch', () => ({ default: mockFetch }));

const { LinearClient } = await import('./linear-client.js');

const workspaceLabels: LinearLabel[] = [
  'Bug',
  'vendor',
  'visual-regression',
  'v2',
  'v2026.01.05',
  'v1.0.0',
  'v1.0.0-blocker',
  'v1.1.0-next.1',
  'v1.1.0-release.candidate.2',
  'v1.1.0',
  'api-v1.0.0',
  'apiXv1.0.0',
].map((name) => ({ id: `id:${name}`, name }));

describe('linear-client', () => {
  const client = new LinearClient('lin_api_test');
  let issueLabels: string[];
  let readError: string | null;

  const issue = () => ({
    id: 'issue-id',
    identifier: 'ENG-1',
    title: 'Issue',
    labels: { nodes: workspaceLabels.filter((label) => issueLabels.includes(label.name)) },
  });

  const nameOf = (id?: string) => workspaceLabels.find((label) => label.id === id)!.name;

  const respond = ({ query, variables }: GraphQLRequest) => {
    if (query.includes('issueAddLabel(')) {
      issueLabels.push(nameOf(variables.labelId));
      return { data: { issueAddLabel: { issue: issue() } } };
    }
    if (query.includes('issueRemoveLabel(')) {
      issueLabels = issueLabels.filter((name) => name !== nameOf(variables.labelId));
      return { data: { issueRemoveLabel: { issue: issue() } } };
    }
    if (query.includes('issueUpdate(')) {
      issueLabels = variables.labelIds!.map(nameOf);
      return { data: { issueUpdate: { issue: issue() } } };
    }
    if (readError) return { errors: [{ message: readError }], data: null };
    return { data: { issue: issue() } };
  };

  beforeEach(() => {
    readError = null;
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (_url, init) => ({
      json: async () => respond(JSON.parse(init.body)),
    }));
  });

  describe('getIssue', () => {
    test('returns null when the issue does not exist', async () => {
      readError = 'Entity not found: Issue - Could not find referenced Issue.';
      await expect(client.getIssue('ENG-404')).resolves.toBeNull();
    });

    test('throws any other error', async () => {
      readError = 'Rate limit exceeded';
      await expect(client.getIssue('ENG-1')).rejects.toThrow('Rate limit exceeded');
    });
  });

  describe('addLabelToIssue', () => {
    test('keeps the labels already on the issue', async () => {
      issueLabels = ['Bug', 'vendor'];
      await client.addLabelToIssue('issue-id', 'id:v1.1.0');
      expect(issueLabels).toEqual(['Bug', 'vendor', 'v1.1.0']);
    });

    test('leaves the issue unchanged when it cannot be read', async () => {
      issueLabels = ['Bug', 'vendor'];
      readError = 'Rate limit exceeded';
      await expect(client.addLabelToIssue('issue-id', 'id:v1.1.0')).rejects.toThrow(
        'Rate limit exceeded',
      );
      expect(issueLabels).toEqual(['Bug', 'vendor']);
    });

    test('does not add a label the issue already has', async () => {
      issueLabels = ['Bug', 'v1.1.0'];
      await client.addLabelToIssue('issue-id', 'id:v1.1.0');
      expect(issueLabels).toEqual(['Bug', 'v1.1.0']);
    });
  });

  describe('removeVersionLabels', () => {
    beforeEach(() => {
      issueLabels = workspaceLabels.map((label) => label.name);
    });

    test('removes only release versions with the exact prefix', async () => {
      await client.removeVersionLabels('issue-id', 'v');
      expect(issueLabels).toEqual([
        'Bug',
        'vendor',
        'visual-regression',
        'v2',
        'v2026.01.05',
        'v1.0.0-blocker',
        'api-v1.0.0',
        'apiXv1.0.0',
      ]);
    });

    test('removes only the labels of the given package', async () => {
      await client.removeVersionLabels('issue-id', 'api-v');
      expect(issueLabels).not.toContain('api-v1.0.0');
      expect(issueLabels).toHaveLength(workspaceLabels.length - 1);
    });
  });
});
