/*
 * Erzeugt alle datumsabhängigen Mock-Fixtures mit genau einem Stichtag. Würde jede Fixture
 * selbst `new Date()` aufrufen, könnte ein Start genau am Monatswechsel Zahlungen, Vertragsbeginne
 * und Zählerstände aus zwei verschiedenen Monaten mischen.
 */
import { createMockConsumptionData } from './mock-consumption-fixtures.mjs';
import { createMoreHousesFixture } from './mock-more-houses-fixtures.mjs';

export function createDatedMockFixtures(now = new Date()) {
  const mockNow = new Date(now.getTime());
  return {
    mockNow,
    consumptionFixture: createMockConsumptionData(mockNow),
    moreHousesFixture: createMoreHousesFixture(mockNow)
  };
}
