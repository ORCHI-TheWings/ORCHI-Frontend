import type {GroupNode} from '@/data/group-tree';
import {groupCards} from '@/data/group-tree';

const node = (
  groupId: string,
  depth: number,
  rootGroupId: string,
  path: string[] = [],
): GroupNode =>
  ({
    group: {groupId, rootGroupId, name: groupId},
    path,
    depth,
    memberCount: 1,
    directMemberCount: 1,
    childCount: 0,
    manageable: depth >= 0,
  }) as unknown as GroupNode;

describe('groupCards', () => {
  it('makes one card per managed tree with its rows below', () => {
    const cards = groupCards({
      managed: [
        node('orch', 0, 'orch'),
        node('flute', 1, 'orch'),
        node('flute1', 2, 'orch'),
        node('solo', 0, 'solo'),
      ],
      joined: [],
    });
    expect(cards.map(c => c.title)).toEqual(['orch', 'solo']);
    expect(cards[0].rows.map(r => [r.node.group.groupId, r.level])).toEqual([
      ['flute', 1],
      ['flute1', 2],
    ]);
    expect(cards[1].rows).toEqual([]);
  });

  it('gathers groups I only belong to under their top group', () => {
    const cards = groupCards({
      managed: [],
      joined: [
        node('violin', 0, 'strings', ['strings']),
        node('viola', 0, 'strings', ['strings']),
        node('band', 0, 'band'),
      ],
    });
    expect(cards.map(c => [c.title, c.header?.group.groupId ?? null])).toEqual([
      ['strings', null],
      ['band', 'band'],
    ]);
    expect(cards[0].rows.map(r => r.node.group.groupId)).toEqual([
      'violin',
      'viola',
    ]);
  });
});
