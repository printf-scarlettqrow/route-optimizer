import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import PageIntro from '../../components/layout/PageIntro';
import styles from './HelpPage.module.css';

type Topic = { title: string; questions: [string, ReactNode][] };

const topics: Topic[] = [
  {
    title: 'Crear y cambiar rutas',
    questions: [
      [
        '¿Cómo armo una ruta nueva?',
        <>
          En <Link to="/rutas?crear=1">Rutas</Link>, pulsa Crear ruta y sigue los cuatro pasos: Colegios,
          Estudiantes, Paradas y Ruta. Arriba eliges la comuna. Al final la app muestra el recorrido más corto
          y lo guardas. El código (R-001, R-002…) se asigna solo.
        </>,
      ],
      [
        'Cerré la ventana a mitad de una ruta. ¿Perdí lo que hice?',
        'No. El borrador queda guardado en este computador. Al volver a Rutas verás «Continuar borrador» para seguir donde quedaste.',
      ],
      [
        'Mi comuna no aparece en la lista. ¿Qué hago?',
        'Abre la lista de comunas y elige «Agregar comuna…» al final. Escribe el nombre y queda disponible para rutas, colegios y paradas.',
      ],
      [
        '¿Cómo cambio una ruta que ya existe?',
        <>
          Abre la ruta en <Link to="/rutas">Rutas</Link> y pulsa Editar recorrido. Puedes cambiar colegios,
          estudiantes y paradas; en el último paso la ruta se calcula de nuevo.
        </>,
      ],
      [
        '¿Qué pasa cuando una ruta va a dos colegios?',
        'La app prueba varias formas de repartir a los estudiantes entre los dos colegios y te propone la más corta. Puedes elegir otra antes de guardar.',
      ],
    ],
  },
  {
    title: 'Paradas y estudiantes',
    questions: [
      [
        '¿Debo contar estudiantes por parada o basta con el total?',
        'Elige lo que tengas. «Totales por nivel» pide solo cuántos estudiantes lleva la ruta. «Por parada» pide cuántos suben en cada parada. El recorrido sale igual en ambos casos.',
      ],
      [
        'La parada que necesito no existe. ¿Cómo la agrego?',
        'En el paso Paradas, busca su nombre y elige crearla, o haz clic en el mapa donde está. También puedes pegar un enlace de Google Maps o unas coordenadas como -34.17, -70.74.',
      ],
      [
        'Tengo las paradas en un Excel. ¿Tengo que escribirlas una por una?',
        'No. En el paso Paradas usa «Importar paradas desde Excel» y sube la hoja con sus nombres y coordenadas.',
      ],
      [
        'Hay dos paradas repetidas. ¿Cómo las junto?',
        <>
          En <Link to="/paradas">Paradas</Link>, elige la que sobra y pulsa Reemplazar…. Sus rutas pasan a
          usar la otra parada y quedan por calcular de nuevo.
        </>,
      ],
      [
        'Corregí la ubicación de una parada. ¿Qué pasa con sus rutas?',
        'Los kilómetros de esas rutas dejan de ser válidos, porque se midieron con la ubicación anterior. Ábrelas y calcúlalas de nuevo.',
      ],
    ],
  },
  {
    title: 'Trabajar con Excel',
    questions: [
      [
        '¿Cómo saco las rutas a Excel?',
        <>
          En <Link to="/exportar">Exportar</Link>, elige todas las comunas o una y descarga el reporte. Trae
          un resumen por ruta, las paradas en el orden optimizado con los km de cada tramo y los horarios.
        </>,
      ],
      [
        '¿Puedo cambiar datos en el Excel y subirlos de vuelta?',
        <>
          Sí. En <Link to="/importaciones">Importaciones</Link> descarga la planilla con tus rutas, cambia las
          columnas de encabezado azul y súbela ahí mismo. Antes de guardar verás qué cambia en cada ruta. Las
          rutas que lo necesiten se calculan solas, y puedes deshacer la importación justo después.
        </>,
      ],
      [
        '¿Qué va en cada columna?',
        'En la planilla de Importaciones, haz clic en el título de la columna: aparece un recuadro con la explicación. La hoja Instrucciones lo resume todo.',
      ],
      [
        '¿Puedo crear rutas nuevas desde Excel?',
        'Sí. En Importaciones descarga la planilla y llena la hoja «Ruta nueva»: arriba los datos de la ruta, abajo sus paradas en orden y al final el colegio. Para crear varias, duplica la hoja. Antes de guardar, la app te pide confirmar las rutas nuevas, y después las calcula.',
      ],
      [
        'Al importar, una ruta salió como omitida. ¿Por qué?',
        'Alguien la cambió en la app después de que descargaste el archivo. Para no borrar ese cambio, la app no la toca. Si prefieres lo que dice tu archivo, pulsa «Usar mi versión».',
      ],
      [
        'Solo una ruta del archivo tiene errores. ¿Tengo que corregirla antes de importar las demás?',
        'No. Si los errores son de ciertas rutas, la revisión ofrece importar el resto sin ellas. Corrígelas después y vuelve a subir el archivo.',
      ],
      [
        'Me equivoqué al importar. ¿Puedo volver atrás?',
        'Sí, con «Deshacer importación», justo después de guardar. Funciona mientras nadie cambie datos en la app; calcular las rutas importadas no lo impide.',
      ],
    ],
  },
  {
    title: 'Entender los resultados',
    questions: [
      [
        '¿La ruta optimizada borra la que ingresé?',
        'No. La app guarda el orden que ingresaste y muestra la ruta optimizada al lado, para comparar kilómetros.',
      ],
      [
        '¿Qué significa la distancia ahorrada?',
        'Es la diferencia entre los kilómetros del orden ingresado y los del orden optimizado. Mide distancia, no costo, tiempo ni auxiliares.',
      ],
      [
        '¿Necesito internet?',
        'Para ver las rutas guardadas, no. Para ver el mapa y calcular rutas nuevas, sí.',
      ],
    ],
  },
];

export default function HelpPage() {
  return (
    <main className={styles.page}>
      <PageIntro description="Respuestas a las dudas más comunes al usar la app." action={null} />
      {topics.map((topic, index) => (
        <section key={topic.title} className={styles.answers} aria-labelledby={`help-topic-${index}`}>
          <h2 id={`help-topic-${index}`}>{topic.title}</h2>
          {topic.questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      ))}
    </main>
  );
}
