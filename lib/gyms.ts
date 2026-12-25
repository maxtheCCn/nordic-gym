/**
 * Gym som hålls isär från appens vanliga gym.
 *
 * Appen är byggd för ett gym: skannern, maskinlistan, den gemensamma
 * maskinparken och baslistan utgår alla från det. Ett separat gym har egna
 * maskiner som aldrig blandas in där — de syns bara på gymmets egen sida.
 *
 * Ligger i en egen fil utan beroenden, så att både db.ts och sidorna kan
 * fråga "hör det här till ett separat gym?" utan att importera varandra.
 */

/**
 * Wee på Storagatan i Sigtuna.
 *
 * Fast id i stället för ett slumpat: skapas gymmet på två enheter innan de
 * hunnit synka blir det samma post, inte två Wee med maskinerna utspridda
 * mellan sig.
 */
export const WEE_GYM_ID = "gym-wee";

export const WEE = {
  id: WEE_GYM_ID,
  key: "wee",
  name: "Wee",
  address: "Storagatan, Sigtuna",
} as const;

const SEPARATE_GYM_IDS = new Set<string>([WEE_GYM_ID]);

/** Sant för gym som har en egen sida och inte hör till appens vanliga gym. */
export function isSeparateGym(gymId: string | undefined | null): boolean {
  return Boolean(gymId && SEPARATE_GYM_IDS.has(gymId));
}

/** Maskinen hör till appens vanliga gym, inte till ett separat. */
export function inMainGym(machine: { gymId: string }): boolean {
  return !isSeparateGym(machine.gymId);
}

/**
 * Vilken "värld" ett gym hör till: det vanliga gymmet, eller ett separat.
 *
 * Används för att avgöra när ett pågående pass hör till ett annat gym. Äldre
 * maskiner kan ligga på gym-id från när appen hade flera klubbar — de räknas
 * alla till det vanliga gymmet, så att ett pass inte delas mitt i.
 */
export function gymGroup(gymId: string | undefined | null): string {
  return isSeparateGym(gymId) ? gymId! : "main";
}
