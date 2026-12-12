import type { DriveStep } from 'driver.js';
import type { StudentCountMode } from '../../types/routes';

export const routeListGuideSteps: DriveStep[] = [
  {
    element: '#route-create-button',
    popover: {
      title: 'Crear una ruta',
      description: 'Abre el flujo para crearla manualmente o importarla desde Excel.',
    },
  },
  {
    element: '#route-catalog-grid',
    popover: {
      title: 'Leer las rutas registradas',
      description: 'Cada ficha es una ruta con su código, comuna y paradas. Haz clic para abrirla.',
    },
  },
];

export const routeMethodGuideSteps: DriveStep[] = [
  {
    element: '#route-manual-option',
    popover: {
      title: 'Crear manualmente',
      description:
        'Selecciona colegios, define cómo registrar estudiantes, agrega paradas y calcula el recorrido.',
    },
  },
  {
    element: '#route-import-option',
    popover: {
      title: 'Importar desde Excel',
      description:
        'Abre Importaciones para crear una ruta nueva o actualizar rutas existentes; los códigos nuevos también crean rutas.',
    },
  },
];

// Descriptions are rendered as HTML by driver.js; <b> marks the words to scan for.
export const schoolsStepGuideSteps: DriveStep[] = [
  {
    element: '#route-wizard-steps',
    popover: {
      title: 'Cuatro pasos',
      description:
        '<b>Colegios</b>, <b>Estudiantes</b> y <b>Paradas</b> describen el recorrido. En <b>Ruta</b> el sistema calcula el orden más corto y lo compara con el orden en que ingresaste las paradas.',
    },
  },
  {
    element: '#route-comuna',
    popover: {
      title: 'Comuna y código',
      description:
        'La comuna define el <b>código</b> de la ruta y qué colegios y paradas puedes elegir. Si ya agregaste alguno, cambiarla los quita y te pide confirmar.',
    },
  },
  {
    element: '#route-school-mode',
    popover: {
      title: 'Uno o dos colegios',
      description:
        '<b>Un colegio:</b> el sistema busca el orden más corto para recoger a todos y llegar.<br><b>Dos colegios:</b> compara tres estrategias de reparto y te muestra cuál recorre menos kilómetros.',
    },
  },
  {
    element: '#route-school-slots',
    popover: {
      title: 'Elige los colegios',
      description:
        'Búscalos por nombre o dirección. El número marca su color en el mapa y en el itinerario: <b>1 azul</b>, <b>2 rojo</b>.',
    },
  },
  {
    element: '#route-schools-map',
    popover: {
      title: 'Mapa',
      description: 'Muestra dónde quedan los colegios. En el paso Paradas se suman las paradas.',
    },
  },
  {
    element: '#route-options',
    popover: {
      title: 'Condiciones',
      description:
        '<b>Dos vueltas</b> y <b>auxiliar</b> se guardan con la ruta y salen en la exportación. Son informativas: no cambian el cálculo.',
    },
  },
];

export function studentsStepGuideSteps(studentCountMode: StudentCountMode, twoSchools: boolean): DriveStep[] {
  return [
    {
      element: '#route-student-count-mode',
      popover: {
        title: 'Cuánto detalle tienes',
        description:
          '<b>Totales por nivel:</b> ingresas cuántos estudiantes lleva la ruta.<br><b>Por parada:</b> ingresas cuántos suben en cada parada y, en Ruta, verás la carga del bus tramo a tramo y su ocupación máxima.',
      },
    },
    ...(studentCountMode === 'total'
      ? [
          {
            element: '#route-student-categories',
            popover: {
              title: twoSchools ? 'Estudiantes por colegio' : 'Estudiantes por nivel',
              description: twoSchools
                ? 'Completa los niveles de <b>cada colegio</b>. Los campos vacíos cuentan como 0.'
                : 'Completa <b>Básica</b>, <b>Media</b>, <b>Párvulos</b> y <b>Laboral</b>. Los campos vacíos cuentan como 0.',
            },
          },
          {
            element: '#route-student-summary',
            popover: {
              title: 'Total en vivo',
              description:
                'El total y las barras por nivel se actualizan mientras escribes, para revisar las cifras antes de seguir.',
            },
          },
        ]
      : [
          {
            element: '#route-student-summary',
            popover: {
              title: 'Qué viene',
              description:
                'En <b>Paradas</b> ingresarás los estudiantes de cada parada. En <b>Ruta</b> verás el gráfico de ocupación.',
            },
          },
        ]),
  ];
}

export function stopsStepGuideSteps(
  studentCountMode: StudentCountMode,
  schoolCount: number,
  stopCount: number,
): DriveStep[] {
  const twoSchools = schoolCount === 2;
  return [
    {
      element: '#route-stop-actions',
      popover: {
        title: 'El orden importa',
        description:
          'El orden de la lista es el <b>orden ingresado</b>. En Ruta el sistema lo compara con el <b>orden optimizado</b> y te muestra cuántos kilómetros se ahorran.',
      },
    },
    {
      element: '#route-stops-map',
      popover: {
        title: 'Agrega desde el mapa',
        description:
          'Los <b>puntos grises</b> son paradas de la comuna: haz clic en uno para agregarlo. Si haces clic en otro lugar del mapa, puedes <b>crear una parada ahí</b>. La línea punteada une las paradas en el orden ingresado.',
      },
    },
    ...(stopCount > 0
      ? [
          {
            element: '#route-stop-list',
            popover: {
              title: 'Ajusta cada parada',
              description: [
                'Usa <b>↑ ↓</b> para cambiar el orden.',
                twoSchools
                  ? 'Los círculos <b>1</b> y <b>2</b> indican a qué colegio va la parada; puede ir a ambos.'
                  : '',
                studentCountMode === 'by_stop'
                  ? 'Ingresa cuántos estudiantes suben por nivel; usa 0 si no sube nadie.'
                  : '',
              ]
                .filter(Boolean)
                .join(' '),
            },
          },
        ]
      : []),
    ...(twoSchools && stopCount > 0
      ? [
          {
            element: '#route-share-all-stops',
            popover: {
              title: 'Asignar todas',
              description:
                'Marca todas las paradas para ambos colegios y luego ajusta las que no correspondan.',
            },
          },
        ]
      : []),
    {
      element: '#route-add-stop',
      popover: {
        title: 'Buscar una parada',
        description: 'También puedes buscarla por nombre en el catálogo de la comuna.',
      },
    },
    {
      element: '#route-create-stop',
      popover: {
        title: 'Crear una parada nueva',
        description:
          'Si no existe, créala con su nombre y ubicación, o pegando un enlace de Google Maps. Queda guardada en el catálogo de Paradas y se agrega al final de la lista. Si ya hay una parada a menos de 50 m, te lo avisamos.',
      },
    },
    {
      element: '#route-import-stops',
      popover: {
        title: 'Muchas paradas de una vez',
        description:
          'Carga las paradas desde la hoja <b>Paradas</b> de un Excel: nombre, coordenadas y a qué colegio van. Las que no estén en el catálogo se crean.',
      },
    },
  ];
}

type PreviewGuideOptions = {
  comparesApproaches: boolean;
  showsOccupancyChart: boolean;
};

export function previewGuideSteps({
  comparesApproaches,
  showsOccupancyChart,
}: PreviewGuideOptions): DriveStep[] {
  return [
    {
      element: '#route-preview-metrics',
      popover: {
        title: 'El resultado',
        description:
          'La <b>distancia optimizada</b> es el recorrido más corto que encontró el cálculo. Se compara con el <b>orden ingresado</b>, es decir, las paradas tal como las ordenaste, y el <b>ahorro</b> es la diferencia.',
      },
    },
    ...(comparesApproaches
      ? [
          {
            element: '#route-approach-results',
            popover: {
              title: 'Elige una estrategia',
              description:
                'Con dos colegios se calculan tres estrategias. La barra azul es la que se guardará; haz clic en otra para cambiarla. La barra rayada es el orden ingresado, como referencia.',
            },
          },
        ]
      : []),
    {
      element: '#route-preview-map',
      popover: {
        title: 'Revisa el mapa',
        description:
          'Cambia entre <b>Optimizado</b> y <b>Orden ingresado</b> para ver ambos recorridos. Los números indican el orden de las visitas.',
      },
    },
    ...(showsOccupancyChart
      ? [
          {
            element: '#route-occupancy-chart',
            popover: {
              title: 'Estudiantes a bordo',
              description:
                'Cuántos estudiantes van en el bus en cada punto: suben en las paradas y bajan en su colegio.',
            },
          },
        ]
      : []),
    {
      element: '#route-preview-actions',
      popover: {
        title: 'Guarda la ruta',
        description: 'Si quieres cambiar algo, vuelve a paradas; el cálculo se repite solo al regresar.',
      },
    },
  ];
}
