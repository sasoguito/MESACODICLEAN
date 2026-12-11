/** Mensaje de arranque según si el servidor ya avisó que está despertando. */
export function bootMessage(waking: boolean, fontsReady: boolean): string {
  if (!fontsReady) return "Cargando MESA…";
  if (waking) return "Despertando el servidor, puede tardar unos segundos";
  return "Abriendo tu sesión…";
}
