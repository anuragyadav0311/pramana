import { describe, expect, it } from 'vitest';
import { pmFilterVisibleGraph } from './pathMapHelpers';

describe('visible Level Map modules', () => {
  it('keeps only visible tile modules and edges between them', () => {
    const graph = pmFilterVisibleGraph(
      [
        { id: 'addition', label: 'Addition' },
        { id: 'multiply', label: 'Multiplication' },
        { id: 'gym', label: 'Gym' },
        { id: 'riddle', label: 'Math Riddles' },
      ],
      [
        ['addition', 'multiply'],
        ['multiply', 'gym'],
        ['gym', 'riddle'],
      ]
    );

    expect(graph.nodes.map(({ id }) => id)).toEqual(['addition', 'multiply']);
    expect(graph.edges).toEqual([['addition', 'multiply']]);
  });
});
