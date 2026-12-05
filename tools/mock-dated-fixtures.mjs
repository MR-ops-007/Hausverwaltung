/*
 * Erzeugt alle datumsabhängigen Mock-Fixtures mit genau einem Stichtag. Würde jede Fixture
 * selbst `new Date()` aufrufen, könnte ein Start genau am Monatswechsel Zahlungen, Vertragsbeginne
 * und Zählerstände aus zwei verschiedenen Monaten mischen.
 *
 * Der Stichtag wird beim Start des Mock-Servers einmal festgelegt und bleibt danach eingefroren
 * (das hält Tests reproduzierbar). Der Browser nimmt dagegen immer das echte Datum: Nach einem
 * Tages- oder Monatswechsel den Mock-Server neu starten.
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
