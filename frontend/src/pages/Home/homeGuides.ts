export const dashboardGuideSteps = [
  {
    element: '#dashboard-global-kpis',
    popover: {
      title: 'Indicadores generales',
      description:
        'Distancia ahorrada compara kilómetros del orden ingresado y optimizado en rutas comparables. Los otros valores cuentan rutas, establecimientos, paradas y estudiantes de toda la operación.',
    },
  },
  {
    element: '#dashboard-distribution-charts',
    popover: {
      title: 'Comparación por comuna',
      description:
        'Rutas por comuna cuenta recorridos. Distancia por comuna compara kilómetros del orden ingresado y del optimizado.',
    },
  },
  {
    element: '#dashboard-commune-filter',
    popover: {
      title: 'Elige una comuna',
      description:
        'Selecciona una comuna para ver sus indicadores, histograma y distribución de estudiantes por nivel.',
    },
  },
];

export const communeDashboardGuideSteps = [
  {
    element: '#dashboard-commune-kpis',
    popover: {
      title: 'Indicadores de la comuna',
      description:
        'Rutas, establecimientos, paradas y estudiantes cuentan registros de la comuna. Distancia ahorrada compara los kilómetros originales y optimizados.',
    },
  },
  {
    element: '#dashboard-distance-histogram',
    popover: {
      title: 'Distribución de distancias',
      description:
        'Cada rango agrupa rutas por kilometraje. Las barras comparan distancia del orden ingresado y optimizado.',
    },
  },
  {
    element: '#dashboard-student-levels',
    popover: {
      title: 'Estudiantes por nivel',
      description:
        'El gráfico muestra cantidades de Párvulos, Media, Básica y Laboral. El texto inferior indica rutas sin desglose completo.',
    },
  },
];
