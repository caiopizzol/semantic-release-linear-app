import { jest, describe, test, expect } from '@jest/globals';
import type { SuccessContext } from 'semantic-release';

const mockFetch = jest.fn<(url: string, init: { body: string }) => Promise<unknown>>();

jest.unstable_mockModule('node-fetch', () => ({ default: mockFetch }));

const { success } = await import('./success.js');
const { setLinearContext } = await import('./context.js');

describe('success', () => {
  test('looks up and links a repository with a dot in its name', async () => {
    const issue = { id: 'issue-id', identifier: 'ENG-1', title: 'Issue', labels: { nodes: [] } };
    const label = { id: 'label-id', name: 'v1.0.0' };
    const requests: { url: string; query: string; variables?: { body?: string } }[] = [];

    mockFetch.mockImplementation(async (url, init) => {
      requests.push({ url, ...JSON.parse(init.body) });
      const data = url.startsWith('https://api.github.com')
        ? {
            repository: {
              commit0: {
                oid: 'abc',
                associatedPullRequests: { nodes: [{ number: 1, headRefName: 'feat/ENG-1-x' }] },
              },
            },
          }
        : {
            issue,
            issueLabels: { nodes: [label] },
            issueAddLabel: { issue },
            issueUpdate: { issue },
            commentCreate: { comment: { id: 'comment-id' } },
          };
      return { json: async () => ({ data }) };
    });

    setLinearContext({
      apiKey: 'lin_api_test',
      teamKeys: ['ENG'],
      labelPrefix: 'v',
      packageName: null,
      githubToken: 'test',
      githubApiUrl: 'https://api.github.com',
    });

    await success({ addComment: true }, {
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
      commits: [{ hash: 'abc' }],
      nextRelease: { version: '1.0.0', type: 'major', gitTag: 'v1.0.0' },
      options: { repositoryUrl: 'https://github.com/acme/site.js.git' },
    } as unknown as SuccessContext);

    const lookup = requests.find(({ url }) => url.startsWith('https://api.github.com'));
    expect(lookup?.query).toContain('repository(owner: "acme", name: "site.js")');

    const comment = requests.find(({ query }) => query.includes('commentCreate('));
    expect(comment?.variables?.body).toContain(
      'https://github.com/acme/site.js/releases/tag/v1.0.0',
    );
  });
});
