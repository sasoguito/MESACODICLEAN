import * as Haptics from "expo-haptics";

/** Háptica suave al agregar al carrito / tocar. */
export async function hapticLight(): Promise<void> {
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // web / sin motor
  }
}

/** Cobro exitoso / confirmación. */
export async function hapticSuccess(): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // web / sin motor
  }
}

/** Error de cobro o acción fallida. */
export async function hapticError(): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // web / sin motor
  }
}
