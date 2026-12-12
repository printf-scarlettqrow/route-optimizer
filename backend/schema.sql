PRAGMA foreign_keys = ON;

CREATE TABLE comuna (
    codigo TEXT PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE
);

CREATE TABLE recorrido (
    id INTEGER PRIMARY KEY,
    codigo TEXT NOT NULL UNIQUE,
    comuna TEXT NOT NULL REFERENCES comuna(codigo),
    origen TEXT NOT NULL DEFAULT 'nueva' CHECK (origen IN ('licitacion', 'nueva')),
    permite_dos_vueltas INTEGER NOT NULL CHECK (permite_dos_vueltas IN (0, 1)),
    requiere_auxiliar INTEGER NOT NULL CHECK (requiere_auxiliar IN (0, 1)),
    total_estudiantes INTEGER CHECK (total_estudiantes IS NULL OR total_estudiantes >= 0),
    alumnos_por_parada INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_por_parada IN (0, 1)),
    alumnos_basica INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_basica >= 0),
    alumnos_media INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_media >= 0),
    alumnos_parvulos INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_parvulos >= 0),
    alumnos_laboral INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_laboral >= 0)
);

CREATE TABLE parada (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    latitud REAL NOT NULL,
    longitud REAL NOT NULL,
    comuna TEXT,
    UNIQUE (latitud, longitud)
);

CREATE TABLE recorrido_parada (
    id INTEGER PRIMARY KEY,
    recorrido_id INTEGER NOT NULL REFERENCES recorrido(id),
    posicion INTEGER NOT NULL CHECK (posicion > 0),
    parada_id INTEGER NOT NULL REFERENCES parada(id),
    UNIQUE (recorrido_id, posicion),
    UNIQUE (id, recorrido_id)
);

CREATE TABLE colegio (
    id INTEGER PRIMARY KEY,
    parada_id INTEGER NOT NULL UNIQUE REFERENCES parada(id)
);

CREATE TABLE horario_colegio (
    id INTEGER PRIMARY KEY,
    colegio_id INTEGER NOT NULL REFERENCES colegio(id),
    entrada_lunes_jueves_min INTEGER CHECK (entrada_lunes_jueves_min BETWEEN 0 AND 1439),
    salida_lunes_jueves_min INTEGER CHECK (salida_lunes_jueves_min BETWEEN 0 AND 1439),
    entrada_viernes_min INTEGER CHECK (entrada_viernes_min BETWEEN 0 AND 1439),
    salida_viernes_min INTEGER CHECK (salida_viernes_min BETWEEN 0 AND 1439),
    UNIQUE (id, colegio_id)
);

CREATE TABLE recorrido_colegio (
    recorrido_id INTEGER NOT NULL REFERENCES recorrido(id),
    colegio_id INTEGER NOT NULL REFERENCES colegio(id),
    horario_id INTEGER,
    PRIMARY KEY (recorrido_id, colegio_id),
    FOREIGN KEY (horario_id, colegio_id) REFERENCES horario_colegio(id, colegio_id)
);

CREATE TABLE alumnos_colegio_recorrido (
    recorrido_id INTEGER NOT NULL,
    colegio_id INTEGER NOT NULL,
    cantidad_alumnos INTEGER NOT NULL CHECK (cantidad_alumnos >= 0),
    alumnos_basica INTEGER CHECK (alumnos_basica IS NULL OR alumnos_basica >= 0),
    alumnos_media INTEGER CHECK (alumnos_media IS NULL OR alumnos_media >= 0),
    alumnos_parvulos INTEGER CHECK (alumnos_parvulos IS NULL OR alumnos_parvulos >= 0),
    alumnos_laboral INTEGER CHECK (alumnos_laboral IS NULL OR alumnos_laboral >= 0),
    PRIMARY KEY (recorrido_id, colegio_id),
    FOREIGN KEY (recorrido_id, colegio_id)
        REFERENCES recorrido_colegio(recorrido_id, colegio_id) ON DELETE CASCADE
);

CREATE TABLE alumnos_parada_colegio (
    recorrido_id INTEGER NOT NULL,
    recorrido_parada_id INTEGER NOT NULL,
    colegio_id INTEGER NOT NULL,
    cantidad_alumnos INTEGER CHECK (cantidad_alumnos IS NULL OR cantidad_alumnos >= 0),
    alumnos_basica INTEGER CHECK (alumnos_basica IS NULL OR alumnos_basica >= 0),
    alumnos_media INTEGER CHECK (alumnos_media IS NULL OR alumnos_media >= 0),
    alumnos_parvulos INTEGER CHECK (alumnos_parvulos IS NULL OR alumnos_parvulos >= 0),
    alumnos_laboral INTEGER CHECK (alumnos_laboral IS NULL OR alumnos_laboral >= 0),
    PRIMARY KEY (recorrido_parada_id, colegio_id),
    FOREIGN KEY (recorrido_parada_id, recorrido_id) REFERENCES recorrido_parada(id, recorrido_id),
    FOREIGN KEY (recorrido_id, colegio_id) REFERENCES recorrido_colegio(recorrido_id, colegio_id)
);

CREATE TABLE distancia_parada (
    recorrido_id INTEGER NOT NULL,
    origen_parada_id INTEGER NOT NULL,
    destino_parada_id INTEGER NOT NULL,
    distancia_km REAL CHECK (distancia_km IS NULL OR distancia_km >= 0),
    PRIMARY KEY (recorrido_id, origen_parada_id, destino_parada_id),
    FOREIGN KEY (origen_parada_id, recorrido_id) REFERENCES recorrido_parada(id, recorrido_id),
    FOREIGN KEY (destino_parada_id, recorrido_id) REFERENCES recorrido_parada(id, recorrido_id)
);

CREATE TABLE comparacion_actual (
    recorrido_id INTEGER PRIMARY KEY REFERENCES recorrido(id),
    creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Two-school strategy behind the optimized order (CF, F, Seq1, Seq2); NULL for one school.
    enfoque TEXT CHECK (enfoque IS NULL OR enfoque IN ('CF', 'F', 'Seq1', 'Seq2'))
);

CREATE TABLE comparacion_parada (
    recorrido_id INTEGER NOT NULL REFERENCES comparacion_actual(recorrido_id) ON DELETE CASCADE,
    configuracion TEXT NOT NULL CHECK (configuracion IN ('entrada', 'optimizada')),
    posicion INTEGER NOT NULL CHECK (posicion > 0),
    recorrido_parada_id INTEGER NOT NULL,
    PRIMARY KEY (recorrido_id, configuracion, posicion),
    FOREIGN KEY (recorrido_parada_id, recorrido_id) REFERENCES recorrido_parada(id, recorrido_id)
);

-- The route as it was right before each change made in the app (newest kept per route).
CREATE TABLE version_recorrido (
    id INTEGER PRIMARY KEY,
    recorrido_id INTEGER NOT NULL REFERENCES recorrido(id) ON DELETE CASCADE,
    creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    motivo TEXT NOT NULL,
    datos TEXT NOT NULL
);
