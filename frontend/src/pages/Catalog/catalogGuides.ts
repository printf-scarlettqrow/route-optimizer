const catalogFilterGuideSteps = [
  {
    element: '#catalog-search',
    popover: {
      title: 'Busca en el catálogo',
      description: 'Filtra por nombre, comuna o código de recorrido.',
    },
  },
  {
    element: '#catalog-commune-filter',
    popover: {
      title: 'Filtra por comuna',
      description: 'Muestra solo registros asociados a la comuna elegida.',
    },
  },
  {
    element: '#catalog-route-filter',
    popover: {
      title: 'Filtra por recorrido',
      description: 'Muestra registros vinculados al recorrido elegido.',
    },
  },
];
export const establishmentCatalogGuideSteps = [
  {
    element: '#catalog-create-button',
    popover: {
      title: 'Crear establecimiento',
      description: 'Agrega un colegio con nombre, comuna y coordenadas.',
    },
  },
  {
    element: '#catalog-first-record-details',
    popover: {
      title: 'Elegir un colegio',
      description: 'Haz clic en un colegio de la lista o en su punto del mapa para ver su ficha.',
    },
  },
  {
    element: '#catalog-map',
    popover: {
      title: 'Mapa',
      description:
        'Cada punto es un colegio. La ficha muestra sus recorridos (ábrelos con un clic), coordenadas y acciones.',
    },
  },
  ...catalogFilterGuideSteps,
];
export const stopCatalogGuideSteps = [
  {
    element: '#catalog-create-button',
    popover: {
      title: 'Crear parada',
      description: 'Registra un punto de recogida o tránsito con nombre, comuna y coordenadas.',
    },
  },
  {
    element: '#catalog-first-record-details',
    popover: {
      title: 'Elegir una parada',
      description: 'Haz clic en una parada de la lista o en su punto del mapa para ver su ficha.',
    },
  },
  {
    element: '#catalog-map',
    popover: {
      title: 'Mapa',
      description:
        'Cada punto es una parada. La ficha muestra sus recorridos (ábrelos con un clic), coordenadas y acciones.',
    },
  },
  ...catalogFilterGuideSteps,
];
export const establishmentFormGuideSteps = [
  {
    element: '#establishments-name',
    popover: {
      title: 'Nombre del colegio',
      description: 'Usa el nombre con que se identifica en el sistema.',
    },
  },
  {
    element: '#establishments-comuna',
    popover: { title: 'Comuna', description: 'Elige la comuna donde está ubicado el establecimiento.' },
  },
  {
    element: '#establishment-form-coordinates',
    popover: {
      title: 'Ubicación exacta',
      description:
        'Haz clic en el mapa, pega un enlace de Google Maps o escribe latitud y longitud en grados decimales.',
    },
  },
  {
    element: '#establishments-save',
    popover: {
      title: 'Guarda el establecimiento',
      description: 'El colegio quedará disponible al asignarlo a rutas.',
    },
  },
];
export const stopFormGuideSteps = [
  {
    element: '#stops-name',
    popover: {
      title: 'Nombre de la parada',
      description: 'Usa un nombre claro para reconocer este punto de recogida o tránsito.',
    },
  },
  {
    element: '#stops-comuna',
    popover: { title: 'Comuna', description: 'Elige la comuna donde está ubicada la parada.' },
  },
  {
    element: '#stop-form-coordinates',
    popover: {
      title: 'Ubicación exacta',
      description: 'Haz clic en el mapa, pega un enlace de Google Maps o escribe latitud y longitud.',
    },
  },
  {
    element: '#stops-save',
    popover: { title: 'Guarda la parada', description: 'Quedará disponible para agregarla a recorridos.' },
  },
];
