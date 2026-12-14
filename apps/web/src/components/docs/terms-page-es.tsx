import { Link } from "@tanstack/react-router";

import {
  DocContents,
  DocFacts,
  DocPage,
  DocSection,
} from "#/components/doc-page.tsx";
import {
  CONTROLLER,
  MERCHANT_OF_RECORD,
  PRIVACY_EMAIL,
  TERMS_UPDATED,
} from "#/lib/legal.ts";

const SECTIONS = [
  { id: "acuerdo", title: "Estos términos" },
  { id: "resumen", title: "En resumen" },
  { id: "quien", title: "Quién puede usar Phemera" },
  { id: "servicio", title: "Qué hace Phemera" },
  { id: "cuentas", title: "Cuentas y dispositivos" },
  { id: "contenido", title: "Lo que compartes" },
  { id: "reglas", title: "Lo que no está permitido" },
  { id: "medidas", title: "Revisiones de seguridad y medidas" },
  { id: "planes", title: "Planes y pagos" },
  { id: "equipos", title: "Equipos, dominios y páginas de enlace" },
  { id: "asistentes", title: "Asistentes de IA y la API" },
  { id: "propiedad", title: "El software y el nombre de Phemera" },
  { id: "terminacion", title: "Fin del uso" },
  { id: "garantias", title: "Sin garantías" },
  { id: "responsabilidad", title: "Límites de responsabilidad" },
  { id: "ley", title: "Ley aplicable y controversias" },
  { id: "cambios", title: "Cambios a estos términos" },
  { id: "generales", title: "Otras condiciones" },
  { id: "contacto", title: "Contacto" },
] as const;

const title = (id: (typeof SECTIONS)[number]["id"]) =>
  SECTIONS.find((section) => section.id === id)?.title ?? id;

const linkClassName = "text-foreground underline";

const email = (
  <a className={linkClassName} href={`mailto:${PRIVACY_EMAIL}`}>
    {PRIVACY_EMAIL}
  </a>
);

const buyerTerms = (
  <a
    className={linkClassName}
    href={MERCHANT_OF_RECORD.buyerTerms}
    rel="noopener"
    target="_blank"
  >
    términos para compradores
  </a>
);

const pricing = (
  <Link className={linkClassName} to="/pricing">
    página de precios
  </Link>
);

const updated = new Date(`${TERMS_UPDATED}T00:00:00Z`).toLocaleDateString(
  "es-MX",
  { day: "numeric", month: "long", timeZone: "UTC", year: "numeric" }
);

export function TermsPageEs() {
  return (
    <DocPage
      lang="es"
      title="Términos del servicio"
      lead="Las reglas para usar Phemera: qué puedes esperar de nosotros, qué esperamos de ti y cómo funcionan los planes de pago."
      alternate={{ label: "Read in English", lang: "en", to: "/terms" }}
    >
      <p className="text-muted-foreground text-sm">
        Última actualización: {updated}. Estos términos aplican a phemera.link,
        a los dominios de enlaces de equipos que apuntan a Phemera, a la API de
        Phemera y a su servidor MCP.
      </p>

      <DocContents label="Contenido" sections={[...SECTIONS]} />

      <DocSection id="acuerdo" title={title("acuerdo")}>
        <p>
          Estos términos son un acuerdo entre tú y {CONTROLLER.name}, la persona
          física que opera Phemera (“nosotros”). Phemera, aunque opera de forma
          remota, tiene su establecimiento en México. Al usar Phemera aceptas
          estos términos. Si no estás de acuerdo, por favor no lo uses.
        </p>
        <p>
          El{" "}
          <Link className={linkClassName} to="/es/privacidad">
            aviso de privacidad
          </Link>{" "}
          explica qué datos personales tratamos y tus derechos sobre ellos. Si
          vives en México, esta versión en español es la que te aplica; en el
          resto del mundo aplica la versión en inglés.
        </p>
      </DocSection>

      <DocSection id="resumen" title={title("resumen")}>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Compartir con dispositivos cercanos es gratis y no requiere cuenta.
            Los planes de pago añaden enlaces, dispositivos guardados, archivos
            más grandes y equipos.
          </li>
          <li>
            Lo que compartes sigue siendo tuyo. Se cifra en tu navegador, no
            podemos leerlo y vence: a las 24 horas en el plan gratuito y a los 7
            días como máximo en los planes de pago. Conserva tu propia copia.
          </li>
          <li>
            No uses Phemera para malware, phishing, contenido ilegal ni nada que
            no tengas derecho a compartir.
          </li>
          <li>
            Los planes de pago los vende Creem, nuestro comerciante registrado
            (merchant of record). Se renuevan hasta que canceles, y si cancelas
            en Plan y facturación conservas el plan hasta que termine el periodo
            que pagaste.
          </li>
          <li>
            Phemera se ofrece tal como es, y nuestra responsabilidad frente a ti
            tiene los límites que se describen abajo.
          </li>
        </ul>
      </DocSection>

      <DocSection id="quien" title={title("quien")}>
        <p>
          Puedes usar Phemera si tienes capacidad para celebrar un contrato en
          el lugar donde vives. Si eres menor de esa edad, úsalo solo con
          permiso de tu madre, padre o tutor, quien acepta estos términos por
          ti. Phemera no está dirigido a menores de 16 años. Para contratar un
          plan de pago debes tener 18 años o la mayoría de edad de tu país.
        </p>
        <p>
          Si usas Phemera en nombre de una empresa u otra organización,
          confirmas que puedes aceptar estos términos por ella, y “tú” también
          se refiere a esa organización. No puedes usar Phemera donde la ley lo
          prohíba, incluidas las sanciones que nos apliquen a nosotros o a
          nuestros proveedores de pagos y alojamiento, ni después de que hayamos
          cerrado tu acceso por incumplir estos términos.
        </p>
      </DocSection>

      <DocSection id="servicio" title={title("servicio")}>
        <p>
          Phemera envía mensajes y archivos entre dispositivos y mediante
          enlaces, y acorta direcciones web. La {pricing} indica qué incluye
          cada plan y sus límites.
        </p>
        <p>
          Phemera sirve para enviar, no para almacenar. Todo lo que compartes
          vence, y al vencer se borra y nadie puede recuperarlo, tampoco
          nosotros. La clave de cada elemento está en su enlace o en el
          dispositivo que lo recibe. Si pierdes el enlace, no podemos recuperar
          su contenido. No uses Phemera como tu única copia de nada.
        </p>
        <p>
          Seguimos mejorando Phemera, así que sus funciones pueden cambiar, y no
          prometemos que esté siempre disponible. Si quitamos una función de un
          plan de pago que tienes contratado, te avisaremos con al menos 30 días
          de anticipación, y podrás cancelar y recibir lo que pagaste por el
          tiempo que no hayas usado.
        </p>
      </DocSection>

      <DocSection id="cuentas" title={title("cuentas")}>
        <p>
          Compartir con dispositivos cercanos no requiere cuenta. Si creas una,
          da información veraz, no compartas tu contraseña, tus passkeys ni tus
          dispositivos con sesión iniciada, y avísanos en {email} si crees que
          alguien más entró. Eres responsable de lo que ocurra con tu cuenta y
          tus dispositivos. Una cuenta es para una sola persona; los equipos
          tienen un lugar por cada integrante.
        </p>
        <p>
          Puedes borrar tu cuenta cuando quieras en Inicio de sesión y
          seguridad. Al borrarla termina tu suscripción y se elimina tu equipo
          si eres quien lo creó. Los dispositivos que no están guardados en una
          cuenta se borran tras 90 días sin uso.
        </p>
      </DocSection>

      <DocSection id="contenido" title={title("contenido")}>
        <p>
          Lo que envías con Phemera te pertenece a ti o a quien ya era su
          titular. No reclamamos ningún derecho sobre ello. Solo nos das el
          permiso que necesitamos para prestar el servicio: guardar tus mensajes
          y archivos cifrados, entregarlos a los dispositivos y enlaces que
          elijas, y borrarlos cuando venzan.
        </p>
        <p>
          Algunas cosas nos llegan de forma legible, porque la función lo
          requiere: las direcciones web que acortas, los nombres de tus
          dispositivos, grupos y equipo, el diseño de tu página de enlace con el
          logotipo o la imagen que subas, y todo lo que se envíe a un
          dispositivo que conectes a un asistente de IA o desde él. Nos permites
          guardarlas, mostrarlas a las personas con quienes compartes y
          tratarlas para que la función opere.
        </p>
        <p>
          Eres responsable de lo que compartes y de tener derecho a compartirlo.
          Cualquiera que tenga un enlace puede abrir su contenido, así que envía
          enlaces solo a personas de confianza y ponle contraseña a un enlace
          corto cuando importe.
        </p>
      </DocSection>

      <DocSection id="reglas" title={title("reglas")}>
        <p>No uses Phemera para enviar, guardar o enlazar:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Malware, o cualquier otra cosa hecha para dañar dispositivos, robar
            datos o entrar a sistemas sin permiso.
          </li>
          <li>
            Phishing, estafas o enlaces que engañen sobre a dónde llevan o quién
            está detrás.
          </li>
          <li>
            Contenido sexual que involucre a menores de edad, o imágenes íntimas
            compartidas sin el consentimiento de quienes aparecen en ellas.
          </li>
          <li>
            Amenazas, acoso, llamados a la violencia o contenido ilegal en el
            lugar donde estás tú o quienes lo reciben.
          </li>
          <li>
            Material que infrinja derechos de autor, marcas, la privacidad u
            otros derechos de alguien.
          </li>
          <li>Spam u otros mensajes masivos que nadie pidió.</li>
        </ul>
        <p>Y tampoco:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Evadas los límites de un plan, el límite diario del plan gratuito o
            un bloqueo que hayamos aplicado, por ejemplo con cuentas o redes
            adicionales.
          </li>
          <li>
            Ataques, sondees o sobrecargues Phemera, adivines códigos de enlaces
            o intentes llegar a elementos, dispositivos o cuentas que no son
            tuyos.
          </li>
          <li>
            Automatices Phemera fuera de la API y el servidor MCP tal como los
            documentamos, ni revendas el acceso sin nuestro acuerdo.
          </li>
          <li>
            Conectes un dominio que no controlas, ni diseñes una página de
            enlace que se haga pasar por otra persona o marca.
          </li>
        </ul>
      </DocSection>

      <DocSection id="medidas" title={title("medidas")}>
        <p>
          Los mensajes y archivos se cifran de extremo a extremo, así que no
          podemos ver su contenido. Lo que sí podemos hacer es:
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Antes de cifrar un archivo, tu navegador calcula sus huellas digitales, y las comparamos con listas públicas de malware conocido. Una coincidencia bloquea la subida automáticamente.",
              term: "Revisar las subidas",
            },
            {
              detail:
                "Comprobamos con Google Web Risk las direcciones que acortas y rechazamos las que señala como peligrosas.",
              term: "Revisar los enlaces cortos",
            },
            {
              detail: (
                <>
                  Escribe a {email} con el enlace y cuál es el problema. Para
                  una queja de derechos de autor, incluye la obra copiada, el
                  enlace, tus datos de contacto y una declaración de que eres
                  titular de los derechos o actúas en su nombre. Leemos todos
                  los reportes.
                </>
              ),
              term: "Atender reportes",
            },
          ]}
        />
        <p>
          Si algo incumple estos términos o la ley, o pone en riesgo a otras
          personas, podemos bloquear una subida, desactivar un enlace, retirar
          una página de enlace o un dominio, limitar un dispositivo, o suspender
          o cerrar una cuenta. Cerramos las cuentas de quienes infringen de
          forma reiterada. Cuando podamos contactarte, te diremos qué hicimos y
          por qué, salvo que la ley lo prohíba o que avisarte cause un daño.
        </p>
        <p>
          Si crees que nos equivocamos, incluso con una subida bloqueada
          automáticamente, escribe a {email} y una persona lo revisará.
          Reportamos contenido a las autoridades cuando la ley lo exige.
        </p>
      </DocSection>

      <DocSection id="planes" title={title("planes")}>
        <p>
          La {pricing} muestra el precio y los límites de cada plan. Los precios
          están en dólares estadounidenses, sin impuestos.
        </p>
        <p>
          Los planes de pago los vende {MERCHANT_OF_RECORD.name} (
          {MERCHANT_OF_RECORD.entity}, {MERCHANT_OF_RECORD.country}), nuestro
          comerciante registrado (merchant of record). Eso hace de Creem el
          vendedor en tu compra: te cobra, añade el IVA o el impuesto sobre
          ventas que corresponda donde vives y te envía el recibo y la factura.
          El cargo aparece en tu estado de cuenta como{" "}
          {MERCHANT_OF_RECORD.statement}. Los {buyerTerms} de Creem también
          aplican a la compra. Estos términos siguen rigiendo Phemera y lo que
          incluye tu plan, y seguimos siendo responsables de prestarlo.
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Un plan de pago es una suscripción que se cobra por adelantado cada mes o cada año. Se renueva automáticamente, al precio vigente en ese momento, hasta que canceles.",
              term: "Renovación",
            },
            {
              detail:
                "Puedes cancelar cuando quieras en Plan y facturación. Conservas el plan hasta que termine el periodo que pagaste, no se te cobra nada más, y después tu cuenta pasa al plan gratuito. Si en cambio cancelas en el portal de clientes de Creem, el plan termina de inmediato, sin reembolso por el resto del periodo.",
              term: "Cancelación",
            },
            {
              detail:
                "Un cambio de plan aplica de inmediato. La diferencia de precio por el resto del periodo se cobra en ese momento, o se reembolsa a tu medio de pago si el plan nuevo cuesta menos. Antes de pasar a un plan menor, los integrantes y dominios de tu equipo deben caber en él. Los dominios adicionales de Multi Team son una suscripción aparte, por dominio; siguen el periodo de facturación del plan y terminan cuando dejas Multi Team.",
              term: "Cambio de plan",
            },
            {
              detail:
                "Si un pago falla, Creem intenta cobrarlo de nuevo y mientras tanto conservas tu plan. Si sigue fallando, tu cuenta pasa al plan gratuito.",
              term: "Pagos fallidos",
            },
            {
              detail:
                "Compartir sigue funcionando, y lo que ya compartiste permanece hasta que venza. Las páginas de enlace, las invitaciones al equipo y los dominios personalizados dejan de funcionar, y los dominios que excedan lo que permite el plan nuevo se eliminan.",
              term: "Paso al plan gratuito",
            },
            {
              detail: (
                <>
                  No reembolsamos el tiempo que no hayas usado, y borrar tu
                  cuenta termina la suscripción de inmediato y sin reembolso.
                  Las excepciones son los casos que estos términos señalan y
                  cualquier derecho que la ley te dé. Cuando la ley de
                  protección al consumidor te permita revocar una compra hecha
                  en línea, por ejemplo dentro de cinco días hábiles en México o
                  de 14 días en el Espacio Económico Europeo y el Reino Unido,
                  escribe a {email} dentro de ese plazo y haremos que Creem te
                  devuelva el pago. Como vendedor, Creem emite los reembolsos y
                  atiende los contracargos; también puedes contactarlo con el
                  enlace de tu recibo.
                </>
              ),
              term: "Reembolsos",
            },
            {
              detail:
                "Si subimos el precio de tu plan, te avisaremos al menos 30 días antes de la primera renovación a la que aplique, para que puedas cancelar antes.",
              term: "Cambios de precio",
            },
          ]}
        />
      </DocSection>

      <DocSection id="equipos" title={title("equipos")}>
        <p>
          Quien crea un equipo elige y paga su plan, invita y retira
          integrantes, y es responsable de cómo el equipo usa Phemera. Los
          integrantes trabajan con el plan de esa persona y comparten su
          almacenamiento. Puede retirar a un integrante en cualquier momento, y
          si borra su cuenta se elimina el equipo con sus dominios y su diseño.
        </p>
        <p>
          Conecta solo dominios que sean tuyos o que controles, y usa en una
          página de enlace solo logotipos e imágenes que tengas derecho a usar.
          Un dominio deja de funcionar cuando el plan del equipo ya no lo
          incluye.
        </p>
      </DocSection>

      <DocSection id="asistentes" title={title("asistentes")}>
        <p>
          Puedes conectar un asistente de IA a Phemera mediante nuestro servidor
          MCP. El dispositivo del asistente recibe una clave de cifrado que
          nuestro servidor conserva, por lo que nuestro servidor puede leer lo
          que se envía a ese dispositivo o desde él, y lo entrega al asistente
          que conectaste. Los dispositivos en un navegador no se ven afectados.
        </p>
        <p>
          Tú eliges el asistente, y los términos de su proveedor determinan qué
          hace con lo que recibe. Eres responsable de lo que envíe o cree en tu
          nombre. Usa la API y el servidor MCP tal como los documentamos y
          dentro de sus límites; podemos cambiarlos conforme cambie Phemera.
        </p>
      </DocSection>

      <DocSection id="propiedad" title={title("propiedad")}>
        <p>
          El software, el nombre, el logotipo y el diseño de Phemera son
          nuestros o de quienes nos los licencian. Mientras cumplas estos
          términos, puedes usar Phemera para ti o para tu organización. Ese
          derecho es personal y no puede cederse. Por favor no uses el nombre ni
          el logotipo de forma que sugiera que te respaldamos.
        </p>
        <p>
          Si nos envías ideas o comentarios, podemos usarlos sin deberte nada.
        </p>
      </DocSection>

      <DocSection id="terminacion" title={title("terminacion")}>
        <p>
          Puedes dejar de usar Phemera en cualquier momento y borrar tu cuenta
          cuando quieras. Podemos suspender o terminar tu acceso si incumples
          estos términos, si la ley lo exige o si dejamos de ofrecer Phemera.
        </p>
        <p>
          Si cerramos Phemera, o terminamos un plan de pago sin que hayas
          incumplido estos términos, te avisaremos cuando sea posible y te
          reembolsaremos lo que pagaste por el tiempo que no hayas usado. Si
          terminamos tu acceso porque incumpliste estos términos, no hay
          reembolso, salvo que la ley disponga otra cosa.
        </p>
        <p>
          Las partes de estos términos pensadas para durar más que tu uso siguen
          aplicando después: tu responsabilidad por lo que compartiste, los
          límites de responsabilidad y la sección sobre ley aplicable y
          controversias.
        </p>
      </DocSection>

      <DocSection id="garantias" title={title("garantias")}>
        <p>
          Trabajamos para que Phemera funcione y sea seguro, pero lo ofrecemos
          tal como es y según esté disponible. Hasta donde la ley lo permite, no
          prometemos nada más allá de estos términos: ni que Phemera funcione
          sin interrupciones o sin errores, ni que cada elemento llegue o dure
          hasta su vencimiento, ni que sirva para un fin en particular.
        </p>
        <p>
          La ley de protección al consumidor puede darte garantías
          irrenunciables. Nada en estos términos te las quita.
        </p>
      </DocSection>

      <DocSection id="responsabilidad" title={title("responsabilidad")}>
        <p>
          Hasta donde la ley lo permite, no respondemos por daños indirectos o
          consecuenciales, por pérdida de ganancias, de negocio o de datos, ni
          por lo que las personas envían, reciben o hacen mediante Phemera. Para
          todo lo demás, nuestra responsabilidad total frente a ti se limita a
          lo que nos pagaste en los 12 meses anteriores al hecho que origina el
          reclamo, o a 50 dólares estadounidenses si esa cantidad es mayor.
        </p>
        <p>
          Estos límites no aplican al dolo o al daño intencional, a la culpa
          grave, a la muerte o las lesiones que causemos, ni a nada más que la
          ley no permita limitar.
        </p>
        <p>
          Si usas Phemera para un negocio y alguien nos reclama por lo que
          compartiste o porque incumpliste estos términos, cubrirás nuestros
          gastos razonables para atender ese reclamo.
        </p>
      </DocSection>

      <DocSection id="ley" title={title("ley")}>
        <p>
          Si algo sale mal, escribe primero a {email}; la mayoría de los
          problemas se resuelve más rápido así. Estos términos se rigen por las
          leyes de México, y las controversias se someten a los tribunales
          competentes de México.
        </p>
        <p>
          Si eres consumidor, conservas la protección de las leyes imperativas
          del país donde vives, y puedes reclamar ante sus tribunales cuando
          esas leyes lo dispongan. En México también puedes acudir a la
          Procuraduría Federal del Consumidor (Profeco).
        </p>
      </DocSection>

      <DocSection id="cambios" title={title("cambios")}>
        <p>
          Cuando estos términos cambien, actualizaremos la fecha al inicio. Si
          un cambio te quita algo o te impone una obligación, avisaremos a
          quienes tengan cuenta, en la aplicación o por correo, al menos 30 días
          antes de que aplique. Usar Phemera después de esa fecha significa que
          aceptas los términos nuevos. Si no los aceptas, deja de usar Phemera y
          cancela tu plan antes.
        </p>
      </DocSection>

      <DocSection id="generales" title={title("generales")}>
        <p>
          Estos términos, junto con la {pricing} para el plan que elijas, son el
          acuerdo completo entre nosotros sobre Phemera. Si un tribunal declara
          inaplicable una parte, el resto sigue vigente. Si no actuamos de
          inmediato ante un incumplimiento, no renunciamos a hacerlo después.
        </p>
        <p>
          No puedes ceder este acuerdo a otra persona sin nuestro
          consentimiento. Nosotros podemos cederlo a quien adquiera Phemera, que
          quedaría obligado por estos términos.
        </p>
      </DocSection>

      <DocSection id="contacto" title={title("contacto")}>
        <p>
          Para preguntas sobre estos términos, un reporte o una solicitud de
          revisión, escribe a {email}.
        </p>
      </DocSection>
    </DocPage>
  );
}
