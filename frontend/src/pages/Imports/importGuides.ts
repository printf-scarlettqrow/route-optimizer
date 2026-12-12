export const importGuideSteps = [
  {
    element: '#import-title',
    popover: {
      title: 'Un solo Excel',
      description:
        'Descarga las rutas en <b>Exportar</b>, edita las columnas de encabezado azul y súbelo aquí. Para crear rutas, agrega filas con un código nuevo.',
    },
  },
  {
    element: '#import-template',
    popover: {
      title: 'Planilla vacía',
      description:
        'Si vas a crear rutas desde cero, parte de esta planilla. La hoja Instrucciones explica cada columna.',
    },
  },
  {
    element: '#import-file-picker',
    popover: {
      title: 'Sube el archivo',
      description:
        'Se revisa al seleccionarlo y no se guarda nada hasta que pulses Guardar cambios. Si hay errores, verás la hoja y la fila. Después de guardar puedes deshacer la importación.',
    },
  },
];
