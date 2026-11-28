import { describe, it, expect } from 'vitest';
import { caseFilterSchema, simulationSchema } from '../../src/contracts';
describe('shared boundaries', () => {
  it('bounds pagination', () => { expect(caseFilterSchema.parse({}).pageSize).toBe(25); expect(caseFilterSchema.safeParse({pageSize:101}).success).toBe(false); });
  it('bounds simulation intervention', () => { expect(simulationSchema.safeParse({activity:'Review',fraction:1}).success).toBe(true); expect(simulationSchema.safeParse({activity:'Review',fraction:1.1}).success).toBe(false); });
});
