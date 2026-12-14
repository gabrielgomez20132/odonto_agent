/**
 * Plantillas de consentimiento con las que arranca un consultorio nuevo.
 *
 * Son un punto de partida redactado en lenguaje claro y con las marcas ya
 * puestas; cada profesional las tiene que revisar y adaptar a su practica y a
 * la normativa que le aplique (en Argentina, la ley 26.529 de derechos del
 * paciente). El sistema nunca las cambia solo: una vez creadas, se editan
 * desde Configuracion.
 */
export type DefaultConsentTemplate = {
  code: string;
  title: string;
  body: string;
  footer: string;
};

const FOOTER =
  "Declaro que lei y entendi este documento, que pude hacer todas las preguntas que quise y que me " +
  "las respondieron en un lenguaje que comprendo. Sé que puedo revocar este consentimiento en " +
  "cualquier momento antes de la practica, sin que eso afecte la atencion que recibo.";

export const DEFAULT_CONSENT_TEMPLATES: DefaultConsentTemplate[] = [
  {
    code: "GENERAL",
    title: "Consentimiento informado para tratamiento odontologico",
    body: `Yo, {{paciente}}, documento {{documento}}, presto mi consentimiento para que en {{clinica}} se me realicen los estudios y tratamientos odontologicos que indique {{profesional}} (matricula {{matricula}}).

Se me explico cual es mi estado de salud bucal, que practicas se proponen, para que sirven y que pasaria si no las hago. Tambien se me informo que existen alternativas y cuales son.

Entiendo que toda practica odontologica tiene riesgos. Los mas frecuentes son dolor o molestias los dias posteriores, inflamacion, sangrado, sensibilidad al frio y al calor, y la posibilidad de que una pieza necesite mas tratamientos de los previstos. Menos frecuentes, pero posibles, son la infeccion, la fractura de una pieza o de un instrumento dentro del conducto, la lesion de un nervio con adormecimiento temporario o permanente de labio o lengua, y las reacciones a la anestesia o a los medicamentos.

Me comprometo a informar cualquier enfermedad, alergia, medicacion o embarazo, y a avisar si algo de eso cambia durante el tratamiento. Tambien se me explico que el resultado depende en buena medida de mi higiene y de que cumpla con los controles.

Practicas previstas: {{practicas}}.
Cobertura: {{cobertura}}.

Se me informo que los datos de mi historia clinica son confidenciales, que puedo acceder a ellos cuando lo pida y que solo se comparten con quien yo autorice o cuando una norma lo exija.`,
    footer: FOOTER,
  },
  {
    code: "EXODONCIA",
    title: "Consentimiento informado para extraccion dentaria",
    body: `Yo, {{paciente}}, documento {{documento}}, presto mi consentimiento para que {{profesional}} (matricula {{matricula}}) realice la extraccion de las piezas indicadas: {{practicas}}.

Se me explico por que la pieza no se puede conservar y cuales serian las alternativas para intentar mantenerla, con sus costos y sus probabilidades de exito.

Entiendo que despues de la extraccion es normal tener dolor, hinchazon, sangrado leve y dificultad para abrir la boca durante algunos dias. Se me informaron los riesgos menos frecuentes: alveolitis (dolor intenso a los pocos dias), infeccion, hematoma, fractura de la tabla osea o de una raiz, comunicacion con el seno maxilar en piezas superiores, y lesion de un nervio con adormecimiento del labio, el menton o la lengua, que en general es temporario y en pocos casos puede ser permanente.

Me comprometo a seguir las indicaciones posteriores: no fumar, no enjuagarme con fuerza las primeras horas, tomar la medicacion indicada y consultar si el dolor aumenta o aparece fiebre.

Se me explico que la falta de una pieza puede hacer que las vecinas se muevan y que conviene evaluar como reemplazarla.`,
    footer: FOOTER,
  },
  {
    code: "ENDODONCIA",
    title: "Consentimiento informado para tratamiento de conducto",
    body: `Yo, {{paciente}}, documento {{documento}}, presto mi consentimiento para que {{profesional}} (matricula {{matricula}}) realice el tratamiento de conducto de las piezas indicadas: {{practicas}}.

Se me explico que el objetivo es conservar la pieza retirando el tejido infectado del interior de la raiz, y que la alternativa habitual, si no se hace, es la extraccion.

Entiendo que el tratamiento tiene una alta tasa de exito pero no es del cien por ciento: puede haber conductos muy curvos o calcificados que no se logren instrumentar por completo, puede fracturarse un instrumento dentro del conducto, puede persistir la infeccion y hacer falta una nueva intervencion o una cirugia apical, y en algunos casos la pieza igual termina extrayendose.

Se me informo que es habitual tener molestias algunos dias, que la pieza queda mas fragil y que casi siempre necesita despues una reconstruccion y muchas veces una corona para no fracturarse, con su costo aparte.

Importe a mi cargo: {{importe}}.`,
    footer: FOOTER,
  },
  {
    code: "IMPLANTE",
    title: "Consentimiento informado para cirugia de implante dental",
    body: `Yo, {{paciente}}, documento {{documento}}, presto mi consentimiento para que {{profesional}} (matricula {{matricula}}) realice la colocacion de implantes dentales: {{practicas}}.

Se me explicaron el procedimiento, los estudios previos necesarios, las alternativas (protesis fija sobre dientes, protesis removible o no reemplazar la pieza) y los tiempos de tratamiento, que pueden extenderse varios meses hasta la corona definitiva.

Entiendo que el implante puede no integrarse al hueso y perderse, que puede necesitar injerto oseo, y que existen riesgos de infeccion, sangrado, hinchazon, dehiscencia de la sutura, lesion de piezas vecinas, lesion nerviosa con adormecimiento del labio o el menton, y en implantes superiores comunicacion con el seno maxilar.

Se me informo que el exito depende de mi salud general, de que no fume y de mantener una higiene estricta con controles periodicos, y que la falta de controles puede llevar a una periimplantitis y a la perdida del implante.

Importe a mi cargo: {{importe}}.`,
    footer: FOOTER,
  },
  {
    code: "ORTODONCIA",
    title: "Consentimiento informado para tratamiento de ortodoncia",
    body: `Yo, {{paciente}}, documento {{documento}}, presto mi consentimiento para el tratamiento de ortodoncia que indique {{profesional}} (matricula {{matricula}}) en {{clinica}}.

Se me explicaron el diagnostico, el plan de tratamiento y su duracion estimada, que puede modificarse segun como responda cada caso.

Entiendo que durante el tratamiento es frecuente tener molestias los dias posteriores a cada activacion, lastimaduras en labios y mejillas, y dificultad para higienizarme. Se me informo que la mala higiene puede provocar caries, manchas blancas definitivas en el esmalte e inflamacion de las encias.

Se me informaron otros riesgos posibles: reabsorcion de las raices, recesion de la encia, anquilosis de alguna pieza, problemas en la articulacion temporomandibular y la necesidad de extracciones o de cirugia ortognatica en algunos casos.

Entiendo que al terminar el tratamiento debo usar contencion segun me indiquen y hacer los controles, y que si no lo hago los dientes tienden a moverse de nuevo. Tambien que faltar a los turnos o no cumplir con los elasticos alarga el tratamiento.

Importe a mi cargo: {{importe}}.`,
    footer: FOOTER,
  },
];
