import { defaultMissionState, formatDtg, phaseAt } from './mission.model';

describe('mission model', () => {
  it('formats a date-time group in Zulu', () => {
    expect(formatDtg(new Date(Date.UTC(2026, 11, 14, 15, 30)))).toBe('141530ZDEC26');
    expect(formatDtg(new Date(Date.UTC(2027, 0, 3, 4, 5)))).toBe('030405ZJAN27');
  });

  it('finds the phase running at a mission time', () => {
    const { phases } = defaultMissionState();
    expect(phaseAt(phases, 0)?.name).toBe('Infiltration');
    expect(phaseAt(phases, 29.9)?.name).toBe('Infiltration');
    expect(phaseAt(phases, 30)?.name).toBe('Actions on objective');
    expect(phaseAt(phases, 500)?.name).toBe('Exfiltration');
    expect(phaseAt(phases, -1)).toBeNull();
    expect(phaseAt([], 10)).toBeNull();
  });

  it('starts with one COA that is active', () => {
    const m = defaultMissionState();
    expect(m.coas).toHaveLength(1);
    expect(m.activeCoaId).toBe(m.coas[0].id);
    expect(m.hHour).toBeNull();
  });
});
