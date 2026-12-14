import type { EducationTopic } from "../../contract";

/**
 * Explicaciones para mostrarle al paciente en la pantalla del consultorio.
 * Son pasos cortos en lenguaje llano: no reemplazan la explicación del
 * profesional ni el consentimiento firmado.
 */
export const EDUCATION: Record<EducationTopic, { title: string; steps: { title: string; text: string }[] }> = {
  implante: {
    title: "Cómo se coloca un implante",
    steps: [
      { title: "Evaluación", text: "Primero se estudia tu caso con radiografías o tomografía para ver el hueso disponible." },
      { title: "Colocación", text: "Con anestesia local se coloca el implante, un pequeño tornillo de titanio, en el hueso." },
      { title: "Cicatrización", text: "El hueso se integra al implante durante unos meses. En ese tiempo se hacen controles." },
      { title: "Pilar y corona", text: "Cuando el implante está firme, se coloca el pilar y sobre él la corona definitiva." },
      { title: "Cuidados", text: "Higiene cuidadosa y controles periódicos para que dure muchos años." },
    ],
  },
  extraccion: {
    title: "Cómo es una extracción",
    steps: [
      { title: "Anestesia", text: "Se anestesia la zona para que no sientas dolor durante el procedimiento." },
      { title: "Extracción", text: "El profesional libera la pieza y la retira con cuidado. Sentís presión, no dolor." },
      { title: "Después", text: "Se coloca gasa para frenar el sangrado. Mordela unos minutos." },
      { title: "Cuidados", text: "Primeras 24 horas: sin enjuagues fuertes, sin escupir, comida blanda y fría." },
    ],
  },
  conducto: {
    title: "Cómo es un tratamiento de conducto",
    steps: [
      { title: "Anestesia", text: "Se anestesia la pieza para que el tratamiento sea sin dolor." },
      { title: "Limpieza", text: "Se retira el nervio infectado y se limpia el interior de la raíz." },
      { title: "Relleno", text: "Los conductos se rellenan y se sellan para evitar nuevas infecciones." },
      { title: "Restauración", text: "Al final se restaura la pieza, muchas veces con una corona para protegerla." },
    ],
  },
  corona: {
    title: "Cómo se coloca una corona",
    steps: [
      { title: "Preparación", text: "Se desgasta un poco la pieza para que la corona encaje con comodidad." },
      { title: "Impresión", text: "Se toma el molde o escaneo para fabricar la corona a tu medida." },
      { title: "Provisoria", text: "Mientras se fabrica, usás una corona provisoria." },
      { title: "Colocación", text: "Se prueba la corona definitiva, se ajusta la mordida y se cementa." },
    ],
  },
  limpieza: {
    title: "Cómo es una limpieza dental",
    steps: [
      { title: "Revisión", text: "El profesional revisa tus encías y tus dientes." },
      { title: "Eliminación del sarro", text: "Se retira el sarro y la placa con ultrasonido." },
      { title: "Pulido", text: "Se pulen los dientes para dejar la superficie lisa y retrasar nueva placa." },
      { title: "Recomendaciones", text: "Te indicamos cómo cepillarte y usar hilo dental según tu caso." },
    ],
  },
  blanqueamiento: {
    title: "Cómo es un blanqueamiento",
    steps: [
      { title: "Evaluación", text: "Se revisa que tus dientes y encías estén sanos antes de empezar." },
      { title: "Protección", text: "Se protegen las encías y se aplica el gel blanqueador." },
      { title: "Activación", text: "El gel actúa durante un tiempo controlado por el profesional." },
      { title: "Cuidados", text: "Por unos días conviene evitar café, té, vino tinto y tabaco." },
    ],
  },
};
