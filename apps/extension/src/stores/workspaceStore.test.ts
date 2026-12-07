import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryArea } from '../background/testUtils';
import { api } from '../services/api';
import { syncWorkspaces } from './workspaceStore';

vi.mock('../services/api', () => ({
  api: {
    listWorkspaces: vi.fn(),
    getWorkspace: vi.fn(),
    createWorkspace: vi.fn(),
    updateWorkspace: vi.fn(),
    deleteWorkspace: vi.fn(),
  },
  getAuth: vi.fn(async () => ({ token: 'test-token' })),
}));

describe('cloud workspace synchronization', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('pulls all pages up to the backend workspace limit', async () => {
    const local = new MemoryArea();
    await local.set({ settings: { cloudWorkspaces: true }, workspaces: [] });
    vi.stubGlobal('chrome', { storage: { local } });

    const items = Array.from({ length: 101 }, (_, index) => ({
      id: `workspace-${index}`,
      name: `Workspace ${index}`,
      tabCount: 0,
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    }));
    vi.mocked(api.listWorkspaces).mockImplementation(async (page = 1) => ({
      items: items.slice((page - 1) * 100, page * 100),
      page,
      pageSize: 100,
      total: items.length,
    }));
    vi.mocked(api.getWorkspace).mockImplementation(async (id) => {
      const item = items.find((workspace) => workspace.id === id)!;
      return {
        workspace: { ...item, tabs: [] },
      };
    });

    const result = await syncWorkspaces();
    const saved = await local.get('workspaces');

    expect(result).toEqual({ pulled: 101, pushed: 0 });
    expect(api.listWorkspaces).toHaveBeenCalledTimes(2);
    expect(api.listWorkspaces).toHaveBeenNthCalledWith(1, 1);
    expect(api.listWorkspaces).toHaveBeenNthCalledWith(2, 2);
    expect((saved.workspaces as unknown[])).toHaveLength(101);
  });
});
