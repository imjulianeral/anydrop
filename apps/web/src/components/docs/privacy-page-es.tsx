import {
  DocContents,
  DocFacts,
  DocPage,
  DocSection,
} from "#/components/doc-page.tsx";
import {
  CONTROLLER,
  EU_REPRESENTATIVE,
  MERCHANT_OF_RECORD,
  PRIVACY_EMAIL,
  PRIVACY_UPDATED,
  UK_REPRESENTATIVE,
} from "#/lib/legal.ts";

const SECTIONS = [
  { id: "responsable", title: "Identidad y domicilio del responsable" },
  { id: "resumen", title: "En resumen" },
  { id: "datos", title: "Datos personales que tratamos" },
  { id: "finalidades", title: "Finalidades del tratamiento" },
  { id: "cookies", title: "Cookies y almacenamiento en el navegador" },
  { id: "destinatarios", title: "Encargados y transferencias" },
  { id: "conservacion", title: "Plazos de conservación" },
  { id: "derechos", title: "Derechos ARCO y revocación del consentimiento" },
  { id: "limitar", title: "Cómo limitar el uso o divulgación" },
  { id: "otras-regiones", title: "Personas fuera de México" },
  { id: "menores", title: "Menores de edad" },
  { id: "seguridad", title: "Seguridad" },
  { id: "cambios", title: "Cambios a este aviso" },
] as const;

const title = (id: (typeof SECTIONS)[number]["id"]) =>
  SECTIONS.find((section) => section.id === id)?.title ?? id;

const email = (
  <a className="text-foreground underline" href={`mailto:${PRIVACY_EMAIL}`}>
    {PRIVACY_EMAIL}
  </a>
);

const creemPrivacy = (
  <a
    className="text-foreground underline"
    href={MERCHANT_OF_RECORD.privacy}
    rel="noopener"
    target="_blank"
  >
    aviso de privacidad
  </a>
);

const updated = new Date(`${PRIVACY_UPDATED}T00:00:00Z`).toLocaleDateString(
  "es-MX",
  { day: "numeric", month: "long", timeZone: "UTC", year: "numeric" }
);

export function PrivacyPageEs() {
  return (
    <DocPage
      lang="es"
      title="Aviso de privacidad"
      lead="Qué datos personales trata Phemera, para qué, quién más los recibe, cuánto tiempo se conservan y cómo ejercer tus derechos."
      alternate={{ label: "Read in English", lang: "en", to: "/privacy" }}
    >
      <p className="text-muted-foreground text-sm">
        Última actualización: {updated}. Este es el aviso de privacidad integral
        de Phemera conforme a la Ley Federal de Protección de Datos Personales
        en Posesión de los Particulares (2025). Aplica a phemera.link, a los
        dominios de enlaces de equipos que apuntan a Phemera, a la API de
        Phemera y a su servidor MCP.
      </p>

      <DocContents label="Contenido" sections={[...SECTIONS]} />

      <DocSection id="responsable" title={title("responsable")}>
        <p>
          {CONTROLLER.name}, persona física, es responsable del tratamiento de
          tus datos personales (en este aviso, “nosotros”). Phemera, aunque
          opera de forma remota, tiene su establecimiento en México.
        </p>
        <p>
          Para cualquier asunto de privacidad, incluidas las solicitudes para
          ejercer tus derechos, escribe a {email}. No hemos designado un oficial
          de protección de datos; esa dirección llega a la persona responsable
          de la privacidad.
        </p>
        <p>
          Representante en la Unión Europea (art. 27 del RGPD):{" "}
          {EU_REPRESENTATIVE}. Representante en el Reino Unido:{" "}
          {UK_REPRESENTATIVE}.
        </p>
      </DocSection>

      <DocSection id="resumen" title={title("resumen")}>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Los mensajes y archivos se cifran en tu navegador antes de subirse.
            Los guardamos, pero no podemos leerlos. La única excepción es un
            dispositivo que conectes a un asistente de IA mediante nuestro
            servidor MCP, como se explica abajo.
          </li>
          <li>
            Puedes compartir sin cuenta. Si creas una, guardamos tu nombre y los
            datos de inicio de sesión que elijas.
          </li>
          <li>
            No vendemos datos personales, no los compartimos para publicidad
            dirigida, no mostramos anuncios y no usamos cookies de rastreo.
          </li>
          <li>
            Lo que compartes dura 7 días como máximo, y borramos lo que queda en
            plazos fijos.
          </li>
        </ul>
      </DocSection>

      <DocSection id="datos" title={title("datos")}>
        <p>
          Recabamos solo lo que cada función necesita. La mayor parte proviene
          de ti o de tu navegador; Cloudflare añade el país desde el que llega
          cada solicitud. No tratamos datos personales sensibles.
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Cada navegador que abre Phemera es un dispositivo: un identificador aleatorio, un nombre visible (generado; puedes cambiarlo), el tipo de dispositivo (teléfono, tableta o computadora), una clave pública de cifrado, la última vez que se vio, un código de sala si te unes a una, y un hash de su dirección IP que no permite recuperarla. El hash sirve para que los dispositivos de una misma red se encuentren; no guardamos la dirección.",
              term: "Uso de Phemera, con o sin cuenta",
            },
            {
              detail:
                "Tu navegador cifra el contenido, el nombre y el tipo del archivo antes de subirlo. Guardamos los datos cifrados, su tamaño, si es archivo o mensaje, los identificadores de los dispositivos que envían y reciben, cuándo se envió, cuándo vence y cuántas veces se abrió. La clave queda en el enlace (después del #, que los navegadores nunca nos envían) o se cifra para el dispositivo que recibe.",
              term: "Mensajes y archivos que envías",
            },
            {
              detail:
                "Antes de cifrar un archivo, tu navegador calcula huellas digitales (MD5 y SHA-256). Las comparamos con listas públicas de malware conocido, como MalwareBazaar de abuse.ch. Si no coinciden, se descartan de inmediato. Si una coincide, la subida se bloquea automáticamente y guardamos un registro (la huella, la lista, la categoría, el identificador del dispositivo y la hora). Puedes pedir que una persona revise el bloqueo.",
              term: "Revisiones de seguridad de las subidas",
            },
            {
              detail:
                "Al acortar una dirección web, la guardamos de forma legible, porque la necesitamos para redirigir a quien la visite. La comprobamos con Google Web Risk, por lo que Google recibe la dirección. La contraseña de un enlace corto se guarda solo como hash con sal.",
              term: "Enlaces cortos a direcciones web",
            },
            {
              detail:
                "Cuando alguien abre un enlace, lo contamos para quien lo creó: el país (según Cloudflare), el tipo de dispositivo, el sistema operativo, el sitio de procedencia, las etiquetas de campaña de la dirección (utm_source y utm_campaign) y la hora. Para contar visitantes únicos calculamos un hash corto de la dirección IP, el agente de usuario del navegador y un valor aleatorio que cambia cada día; el valor y los hashes se borran diariamente. No guardamos las direcciones IP de quienes visitan. Quien creó el enlace ve solo totales.",
              term: "Personas que abren tus enlaces",
            },
            {
              detail:
                "La cuenta es opcional. Guarda tu nombre y, según cómo inicies sesión: el identificador, el correo electrónico y la foto de tu cuenta de Google o GitHub (con Google solo pedimos tu correo y perfil básico; con GitHub leemos tu perfil público y tus correos para encontrar el principal verificado, y guardamos solo ese), las claves públicas de tus passkeys con su nombre, el modelo del autenticador y su último uso, o tu correo electrónico con una contraseña, que guardamos solo como hash Argon2id. Si inicias sesión con correo, te enviamos un enlace para confirmar la dirección y otro si pides restablecer la contraseña. Para frenar los intentos de adivinar contraseñas, contamos los intentos recientes de inicio de sesión por correo y por red, como contadores con hash. También guardamos qué dispositivos agregaste a la cuenta.",
              term: "Cuentas",
            },
            {
              detail:
                "El nombre del equipo, los nombres y correos de sus integrantes, los correos que invitas y quién invitó, los dominios propios y el diseño de la página de enlaces (título, colores y el logotipo o imagen de fondo que subas). Las invitaciones se envían por correo mediante Cloudflare.",
              term: "Equipos",
            },
            {
              detail:
                "Los planes de pago los vende Creem, nuestro comerciante registrado (merchant of record), que recaba directamente al pagar los datos de tu tarjeta, tu dirección de facturación y tus datos fiscales; nunca vemos números de tarjeta. Al pagar le damos a Creem tu correo (o tu identificador de cliente en Creem, cuando ya lo tienes) y tu identificador de cuenta. Recibimos tu identificador de cliente en Creem, plan, periodicidad, cuántos dominios adicionales compras, estado de la suscripción y fecha de renovación, además del importe, la moneda y la fecha de cada pago. En el plan gratuito contamos los bytes subidos por día desde cada red, con un hash de su dirección IP, para aplicar el límite diario.",
              term: "Planes y pagos",
            },
            {
              detail:
                "Si conectas un asistente de IA a Phemera mediante nuestro servidor MCP, el dispositivo del asistente recibe una clave de cifrado que guarda nuestro servidor. Por eso nuestro servidor puede leer lo que se envía a ese dispositivo o desde él, y lo entrega al asistente que conectaste. Los dispositivos en un navegador no se ven afectados.",
              term: "Asistentes de IA (MCP)",
            },
            {
              detail:
                "Conteos diarios por dispositivo: enlaces creados, aperturas, descargas, envíos, recepciones y bytes; alimentan tu panel. Nuestros proveedores de alojamiento también procesan direcciones IP y datos de las solicitudes para entregar el sitio y protegerlo de ataques, y guardan registros operativos de corta duración.",
              term: "Estadísticas de uso y datos técnicos",
            },
          ]}
        />
        <p>
          No usamos tus datos para entrenar modelos de IA ni para elaborar
          perfiles. La única decisión automatizada es la revisión de malware
          descrita arriba.
        </p>
      </DocSection>

      <DocSection id="finalidades" title={title("finalidades")}>
        <p>
          Finalidades primarias, necesarias para el servicio que solicitas y que
          no requieren tu consentimiento: operar el intercambio con dispositivos
          cercanos, los enlaces, las cuentas, los equipos y los planes de pago;
          entregar lo que envías y aplicar sus límites; mostrar estadísticas a
          quien crea un enlace; mantener la seguridad del servicio, revisar
          subidas y enlaces para evitar daños y prevenir abusos; y cumplir
          obligaciones legales, como las fiscales.
        </p>
        <p>
          Finalidad secundaria, que no es necesaria para el servicio: mejorar
          Phemera a partir de conteos de uso agregados. Si no quieres que tus
          datos se usen para esta finalidad, escribe a {email} en cualquier
          momento; negarte no afecta el servicio.
        </p>
        <p>
          Si vives en el Espacio Económico Europeo, el Reino Unido o Suiza, las
          bases jurídicas son: la ejecución del contrato contigo (funciones que
          solicitas), nuestro interés legítimo (seguridad, prevención de abusos,
          estadísticas de enlaces y mejora del servicio con datos agregados;
          puedes oponerte en cualquier momento) y el cumplimiento de
          obligaciones legales.
        </p>
      </DocSection>

      <DocSection id="cookies" title={title("cookies")}>
        <p>
          Phemera usa una sola cookie, <code>_phemera_account</code>, al iniciar
          sesión. Mantiene tu sesión abierta hasta 7 días y protege tu cuenta
          contra solicitudes de otros sitios. El navegador también guarda, solo
          en tu dispositivo: el identificador y las claves de cifrado del
          dispositivo, las claves de los enlaces que creaste (para que puedas
          volver a abrirlos), tu historial de envíos, tu tema visual y una copia
          de la aplicación para que funcione sin conexión.
        </p>
        <p>
          Todo esto es estrictamente necesario para las funciones que usas. No
          usamos web beacons ni cookies de analítica, publicidad o rastreo de
          terceros. Puedes borrar las cookies y el almacenamiento desde la
          configuración de tu navegador; si lo haces, se cerrará tu sesión y ese
          navegador olvidará su historial.
        </p>
      </DocSection>

      <DocSection id="destinatarios" title={title("destinatarios")}>
        <p>
          Estos proveedores tratan datos personales por nuestra cuenta, bajo
          contrato, como encargados (remisiones que no requieren tu
          consentimiento), salvo donde se indica:
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Alojamiento, entrega de contenido, almacenamiento de archivos (R2), nuestros servidores, envío de correo, dominios propios y protección contra ataques.",
              term: "Cloudflare, Inc. (Estados Unidos)",
            },
            {
              detail:
                "Nuestra base de datos, alojada en el este de Estados Unidos.",
              term: "PlanetScale, Inc. (Estados Unidos)",
            },
            {
              detail: (
                <>
                  Vende los planes de pago como nuestro comerciante registrado.
                  Para la venta en sí, el cobro, los impuestos, la facturación y
                  la prevención de fraude, Creem es responsable independiente
                  conforme a su propio {creemPrivacy}, que también explica cómo
                  ejercer tus derechos ante él. Es una transferencia necesaria
                  para cumplir la compra que haces, por lo que no requiere tu
                  consentimiento.
                </>
              ),
              term: `${MERCHANT_OF_RECORD.entity}, que opera como ${MERCHANT_OF_RECORD.name} (${MERCHANT_OF_RECORD.country})`,
            },
            {
              detail:
                "Inicio de sesión con Google, si lo eliges, y comprobación de direcciones de enlaces cortos con Web Risk.",
              term: "Google LLC (Estados Unidos)",
            },
            {
              detail: "Inicio de sesión con GitHub, si lo eliges.",
              term: "GitHub, Inc. (Estados Unidos)",
            },
          ]}
        />
        <p>
          Descargamos listas de malware de abuse.ch sin enviarle ningún dato
          tuyo. Solo transferimos datos personales sin tu consentimiento en los
          casos que permite la ley: cuando una autoridad competente lo requiere,
          para proteger la seguridad de las personas o nuestros derechos, o si
          el servicio pasa a otra persona, que quedaría obligada por este aviso.
          No vendemos datos personales.
        </p>
        <p>
          Nuestra base de datos y proveedores están principalmente en Estados
          Unidos, y Cloudflare sirve Phemera desde centros de datos de todo el
          mundo. Creem está en Estonia, en la Unión Europea. Para datos que
          salen del Espacio Económico Europeo, el Reino Unido o Suiza usamos las
          Cláusulas Contractuales Tipo de la Comisión Europea (con sus anexos
          del Reino Unido y Suiza) o el Marco de Privacidad de Datos UE-EE. UU.
          cuando el proveedor está certificado.
        </p>
      </DocSection>

      <DocSection id="conservacion" title={title("conservacion")}>
        <DocFacts
          items={[
            {
              detail:
                "Se borran al vencer: a las 24 horas en el plan gratuito y a los 7 días como máximo en planes de pago. El almacenamiento elimina cualquier resto en 8 días.",
              term: "Archivos cifrados",
            },
            {
              detail: "Se borran al vencer.",
              term: "Mensajes cifrados y claves para quien recibe",
            },
            {
              detail: "Se borran 30 días después del vencimiento.",
              term: "Registros de envíos (tamaño, dispositivos, horas)",
            },
            {
              detail:
                "Se borran al vencer. Los que hiciste permanentes duran hasta que los borres.",
              term: "Enlaces cortos",
            },
            {
              detail:
                "Se borran tras 90 días sin uso, con lo que enviaron y recibieron, salvo que tengan un enlace vigente.",
              term: "Dispositivos sin cuenta",
            },
            {
              detail:
                "Hasta que borres tu cuenta. Al borrarla también se cancela tu suscripción y se elimina tu equipo si eres su titular, con sus dominios y diseño. Sus dispositivos siguen después la regla de 90 días.",
              term: "Cuentas y dispositivos guardados",
            },
            { detail: "400 días.", term: "Estadísticas de enlaces y de uso" },
            {
              detail:
                "Se borran a diario. Contadores de subida del plan gratuito: en 2 días.",
              term: "Hashes de visitantes y su valor diario",
            },
            { detail: "1 año.", term: "Coincidencias de malware" },
            {
              detail:
                "Válidas 7 días; el registro se borra 90 días después de aceptarse, revocarse o vencer.",
              term: "Invitaciones a equipos",
            },
            { detail: "7 días.", term: "Sesiones" },
            {
              detail:
                "Los enlaces de confirmación sirven 24 horas y los de restablecimiento 15 minutos, una sola vez. Un inicio de sesión con correo que nunca se confirma se borra a los 7 días, junto con su cuenta si era su única forma de entrar.",
              term: "Confirmación de correo y restablecimiento de contraseña",
            },
            {
              detail:
                "Cada contador abarca 15 minutos y se borra en la siguiente limpieza.",
              term: "Contadores de intentos de inicio de sesión",
            },
            {
              detail:
                "Creem las conserva según sus obligaciones (7 años conforme a la ley contable de Estonia), y nosotros el tiempo que exija la ley fiscal (5 años en México).",
              term: "Registros de facturación",
            },
          ]}
        />
      </DocSection>

      <DocSection id="derechos" title={title("derechos")}>
        <p>
          Tienes derecho a acceder a tus datos personales y a las condiciones de
          su tratamiento, a rectificarlos si son inexactos o están incompletos,
          a cancelarlos y a oponerte a su tratamiento, incluido el tratamiento
          automatizado que te afecte, como un bloqueo de subida (derechos ARCO).
          También puedes revocar tu consentimiento y pedir tus datos en un
          formato portable.
        </p>
        <p>
          Muchas acciones puedes hacerlas tú: cambiar el nombre o quitar
          dispositivos, borrar enlaces y borrar tu cuenta en Inicio de sesión y
          seguridad. Para lo demás, escribe a {email} con:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>tu nombre y un correo para responderte;</li>
          <li>
            un documento que acredite tu identidad o, si actúas por otra
            persona, la de quien representas y tu facultad para hacerlo;
          </li>
          <li>
            qué derecho quieres ejercer y sobre qué datos, con lo que ayude a
            localizarlos (el correo de tu cuenta, el dispositivo o los enlaces);
          </li>
          <li>en una rectificación, el cambio que pides.</li>
        </ul>
        <p>
          Te responderemos en un máximo de 20 días hábiles, y si procede,
          haremos efectiva la solicitud dentro de los 15 días hábiles
          siguientes. Ejercer tus derechos es gratuito. Si no estás de acuerdo
          con la respuesta, puedes responder pidiendo una revisión o acudir a la
          Secretaría Anticorrupción y Buen Gobierno, autoridad de protección de
          datos personales.
        </p>
      </DocSection>

      <DocSection id="limitar" title={title("limitar")}>
        <p>
          No enviamos publicidad ni comunicaciones de mercadotecnia. Para
          limitar el uso o la divulgación de tus datos puedes negarte a la
          finalidad secundaria, borrar dispositivos, enlaces o tu cuenta, o
          escribirnos a {email} para que registremos tu solicitud.
        </p>
      </DocSection>

      <DocSection id="otras-regiones" title={title("otras-regiones")}>
        <p>
          El aviso en inglés detalla los derechos que reconocen el RGPD (Espacio
          Económico Europeo), el Reino Unido, Suiza, las leyes estatales de
          Estados Unidos (incluida California), Brasil, Canadá y otros países.
          Donde vivas, tienes los derechos que te da tu ley y puedes ejercerlos
          escribiendo a {email}.
        </p>
      </DocSection>

      <DocSection id="menores" title={title("menores")}>
        <p>
          Phemera no está dirigido a menores de 16 años. Si no tienes la edad
          para aceptar servicios en línea donde vives, úsalo solo con permiso de
          tu madre, padre o tutor. Si sabemos que tenemos datos de un menor de
          13 años sin ese permiso, los borramos. Escríbenos a {email} si crees
          que es el caso.
        </p>
      </DocSection>

      <DocSection id="seguridad" title={title("seguridad")}>
        <p>
          El contenido se cifra de extremo a extremo, las conexiones usan TLS,
          los tokens de sesión y las contraseñas se guardan solo como hash, y el
          acceso a nuestros sistemas se limita al responsable. Ningún sistema es
          perfectamente seguro. Si una vulneración afecta tus datos, te
          avisaremos a ti y a las autoridades como lo exija la ley.
        </p>
      </DocSection>

      <DocSection id="cambios" title={title("cambios")}>
        <p>
          Cuando este aviso cambie, actualizaremos la fecha al inicio. Si un
          cambio afecta cómo se usan tus datos, avisaremos a quienes tengan
          cuenta en la aplicación o por correo antes de que surta efecto.
        </p>
      </DocSection>
    </DocPage>
  );
}
