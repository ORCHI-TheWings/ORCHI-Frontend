import {type GroupNode, pathRowsOf} from '@/data/group-tree';

const node = (
  groupId: string,
  parentGroupId: string | null,
  path: string[],
): GroupNode =>
  ({
    group: {groupId, parentGroupId, name: groupId},
    path,
    depth: path.length,
  }) as unknown as GroupNode;

describe('pathRowsOf', () => {
  // The managed tree starts at 플루트 파트; OO 오케스트라 above it is not managed here.
  const part = node('part', 'orch', ['orch']);
  const first = node('first', 'part', ['orch', 'part']);
  const desk = node('desk', 'first', ['orch', 'part', 'first']);
  const rows = [part, first, desk];

  it('links only the ancestors inside the managed tree', () => {
    expect(pathRowsOf(desk, rows)).toEqual([undefined, part, first]);
    expect(pathRowsOf(first, rows)).toEqual([undefined, part]);
  });

  it('links nothing for the top of the managed tree', () => {
    expect(pathRowsOf(part, rows)).toEqual([undefined]);
  });
});
