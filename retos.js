// Retos de Supervivencia. El orden de estas listas importa: el reto de cada día sale de barajarlas
// con una semilla fija, así que a todo el mundo le toca lo mismo el mismo día.
// Si se añaden, van AL FINAL (y aun así cambiará el sorteo a partir del día en que se suban).
//
// RETOS (qué comes):
//   tipo: ayuno · mono (monodieta) · prueba     d: dificultad de 1 a 5
//   ventana: [hora desde la que puedes comer, hora hasta la que puedes comer]
//   kcal: límite del día (la app lleva la cuenta) · piezas: n.º de piezas del día (contador)
//   bocado: minutos de espera entre bocado y bocado (temporizador)
const RETOS = [
  // ---------- Ayunos ----------
  { id: 'puesta-sol', e: '🌅', t: 'Hasta la puesta de sol', tipo: 'ayuno', d: 4, ventana: [20, 24],
    reglas: ['No comes nada hasta las 20:00.', 'Desde las 20:00, cena normal (sin atracón: un plato y postre).'],
    tip: 'Las horas peores suelen ser a media mañana y sobre las 17:00. Un caldo sin grasa o un café te ayudan a pasarlas.' },
  { id: '20-4', e: '🔥', t: 'Ventana estrecha', tipo: 'ayuno', d: 3, ventana: [16, 20],
    reglas: ['Solo puedes comer entre las 16:00 y las 20:00.', 'Dentro de la ventana, come con calma: proteína primero.'] },
  { id: 'omad', e: '🍖', t: 'Una sola comida', tipo: 'ayuno', d: 4,
    reglas: ['Hoy solo comes una vez, en una sentada de una hora como máximo.', 'Tú eliges la hora, pero una vez empiezas, el reloj corre.'],
    tip: 'Haz que esa comida tenga mucha proteína y verdura: te durará hasta mañana.' },
  { id: 'cierre-18', e: '🌄', t: 'Cierre de campamento', tipo: 'ayuno', d: 2, ventana: [0, 18],
    reglas: ['Tu última comida es antes de las 18:00.', 'Desde las 18:00 hasta mañana, cocina cerrada.'] },
  { id: 'sin-cena', e: '🌙', t: 'Noche sin cena', tipo: 'ayuno', d: 3, ventana: [0, 15],
    reglas: ['Comes con normalidad hasta las 15:00.', 'Después, nada hasta mañana: hoy no hay cena.'],
    tip: 'Acuéstate pronto: el sueño es el mejor escondite contra el hambre.' },
  { id: 'solo-manana', e: '🐓', t: 'Solo al amanecer', tipo: 'ayuno', d: 5, ventana: [0, 11],
    reglas: ['Solo puedes comer antes de las 11:00.', 'Desayuna fuerte. El resto del día, nada.'],
    tip: 'Huevos, yogur griego, avena y fruta: un desayuno que aguante. Prepara infusiones para la tarde.' },
  { id: 'vigia', e: '🔭', t: 'El vigía', tipo: 'ayuno', d: 3, ventana: [14, 19],
    reglas: ['No comes hasta las 14:00.', 'Y a las 19:00 se cierra la cocina.'] },
  { id: 'ultimo', e: '🏴', t: 'El último superviviente', tipo: 'ayuno', d: 5, ventana: [20, 24], kcal: 800,
    reglas: ['No comes nada hasta las 20:00.', 'Y a las 20:00, como mucho 800 kcal.'],
    tip: 'El reto más duro de todos. Si hoy tienes que entrenar fuerte o conducir mucho, tómatelo con cabeza.' },

  // ---------- Monodietas ----------
  { id: 'yogures', e: '🥛', t: 'Sobrevive a base de yogures', tipo: 'mono', d: 3, kcal: 1300,
    reglas: ['Hoy solo comes yogures: naturales, griegos o kéfir, sin azúcar añadido.', 'Puedes añadirles canela, cacao puro o café.', 'Máximo 1300 kcal.'],
    tip: 'El griego natural llena mucho más que el normal. Mezcla de varios tipos para no aburrirte.' },
  { id: 'huevos', e: '🥚', t: 'Huevonauta', tipo: 'mono', d: 3, kcal: 1300,
    reglas: ['Solo huevos: cocidos, a la plancha, tortilla, revueltos…', 'Sal, especias y una cucharada de aceite al día.', 'Máximo 1300 kcal (unos 15 huevos).'] },
  { id: 'fruta', e: '🍌', t: 'Día del náufrago', tipo: 'mono', d: 3, kcal: 1300,
    reglas: ['Naufragaste en una isla tropical: solo fruta.', 'Toda la que quieras hasta 1300 kcal, sin zumos.'],
    tip: 'Mezcla fruta dulce (plátano, uva) con fruta que llena (manzana, pera, naranja).' },
  { id: 'latas', e: '🥫', t: 'Isla de las latas', tipo: 'mono', d: 3, piezas: 3,
    reglas: ['Solo comida de lata o tarro: atún, sardinas, mejillones, legumbres, pimientos…', 'Como mucho 3 latas en todo el día.', 'Ninguna de más de 250 kcal (mira la etiqueta). Puedes calentarlas, pero nada fresco.'] },
  { id: 'patatas', e: '🥔', t: 'Rancho de patata', tipo: 'mono', d: 3, kcal: 1400,
    reglas: ['Solo patatas: cocidas, al horno o al microondas. Nunca fritas.', 'Sal, pimentón y especias permitidos. Nada de salsas.', 'Máximo 1400 kcal.'] },
  { id: 'caldo', e: '🍲', t: 'Caldo de refugio', tipo: 'mono', d: 3, kcal: 1200,
    reglas: ['Solo líquidos: caldos, cremas de verdura, leche, kéfir y batidos caseros.', 'Nada que haya que masticar.', 'Máximo 1200 kcal.'] },
  { id: 'pescador', e: '🎣', t: 'El pescador', tipo: 'mono', d: 2,
    reglas: ['Solo pescado, marisco y verdura.', 'Ni pan, ni pasta, ni arroz, ni carne.'] },
  { id: 'cavernas', e: '🦴', t: 'Carnívoro de las cavernas', tipo: 'mono', d: 3,
    reglas: ['Solo carne, pescado y huevos.', 'Nada vegetal, nada procesado (ni embutido).'],
    tip: 'Bebe mucha agua y añade sal: los primeros días sin hidratos se pierde mucho líquido.' },
  { id: 'huerto', e: '🥬', t: 'El huerto', tipo: 'mono', d: 4,
    reglas: ['Solo verduras y hortalizas, crudas o cocinadas.', 'Ni legumbres, ni patata, ni fruta.', 'Una cucharada de aceite de oliva en todo el día.'],
    tip: 'Hoy toca volumen: ensaladas gigantes, cremas, verdura al horno. Comer mucho y casi sin calorías.' },
  { id: 'legumbres', e: '🫘', t: 'Rancho de legumbres', tipo: 'mono', d: 2, kcal: 1500,
    reglas: ['Solo legumbres (lentejas, garbanzos, alubias…) y verduras.', 'Sin chorizo ni morcilla. Máximo 1500 kcal.'] },
  { id: 'yogur-fruta', e: '🍓', t: 'Desayuno eterno', tipo: 'mono', d: 2, kcal: 1300,
    reglas: ['Todo el día solo yogur y fruta.', 'Máximo 1300 kcal.'] },
  { id: 'crudo', e: '🔪', t: 'Sin fuego', tipo: 'mono', d: 3,
    reglas: ['Perdiste el mechero: nada cocinado.', 'Ni fuego, ni horno, ni microondas, ni tostadora. Solo lo que se come crudo.'],
    tip: 'Fruta, verdura cruda, frutos secos, yogur, queso, conservas, jamón… hay más de lo que parece.' },
  { id: 'olla', e: '🫕', t: 'Sopa de piedra', tipo: 'mono', d: 2,
    reglas: ['Por la mañana cocinas una sola olla de sopa o guiso.', 'Hoy solo comes de esa olla. Cuando se acaba, se acabó.'] },
  { id: 'prisionero', e: '⛓️', t: 'Pan y agua', tipo: 'mono', d: 4,
    reglas: ['Estás en la mazmorra: solo pan y agua.', 'Como mucho una barra de pan en todo el día. Sin nada dentro ni encima.'] },
  { id: 'arroz', e: '🍚', t: 'Cuenco de arroz', tipo: 'mono', d: 4, piezas: 3,
    reglas: ['Solo arroz blanco cocido, con sal y especias.', 'Como mucho 3 cuencos pequeños en todo el día.'] },
  { id: 'verde', e: '🟢', t: 'Día verde', tipo: 'mono', d: 3,
    reglas: ['Solo puedes comer cosas que sean verdes por dentro y por fuera.', 'Lechuga, brócoli, pepino, calabacín, kiwi, uvas verdes, guisantes…'] },

  // ---------- Pruebas ----------
  { id: 'tupper', e: '🎒', t: 'La mochila', tipo: 'prueba', d: 3,
    reglas: ['Por la mañana llenas un solo táper pequeño (medio litro): es toda tu comida del día.', 'Lo que no esté en el táper no existe.'] },
  { id: 'tortuga', e: '🐢', t: 'A ritmo de tortuga', tipo: 'prueba', d: 3, bocado: 5,
    reglas: ['Solo puedes dar un bocado cada 5 minutos.', 'Usa el botón de la app: cuando das un bocado, empieza la cuenta atrás.'],
    tip: 'Con esta espera, el cuerpo se da cuenta de que está lleno mucho antes de lo normal.' },
  { id: 'platito', e: '🍽️', t: 'El platito', tipo: 'prueba', d: 3,
    reglas: ['Cada comida cabe en un plato de postre.', 'Sin apilar, sin repetir y sin segundo plato.'] },
  { id: 'vaso', e: '🥤', t: 'Un vaso por comida', tipo: 'prueba', d: 4,
    reglas: ['Todo lo que comas en cada comida tiene que caber en un vaso normal.', 'Si no cabe en el vaso, no se come.'] },
  { id: 'combate', e: '🎖️', t: 'Ración de combate', tipo: 'prueba', d: 4,
    reglas: ['Dos comidas en todo el día.', 'Cada una: una lata de atún y una pieza de fruta. Nada más.'] },
  { id: 'diez', e: '🔟', t: 'Diez cosas', tipo: 'prueba', d: 4, piezas: 10,
    reglas: ['En todo el día solo puedes comer 10 cosas.', 'Una cosa es un huevo, una fruta, un yogur, una loncha, una rebanada de pan, un puñado…'] },
  { id: 'cinco-bocados', e: '✋', t: 'Cinco bocados', tipo: 'prueba', d: 5,
    reglas: ['En cada comida solo puedes dar cinco bocados.', 'Tres comidas como mucho.'] },
];

// REQUISITOS para poder comer: lo que hay que hacer antes de comer algo.
//   cuando: 'cada' (antes de cada comida) o 'primera' (una vez, antes de la primera comida del día)
//   pasos: tareas en orden, una antes de cada comida (cuando se acaban, no hay más comidas ese día)
// Las escaleras son siempre las de la planta principal a la de arriba. Nada de cocina ni salón.
const REQUISITOS = [
  // ---------- Antes de cada comida ----------
  { id: 'sentadillas', e: '🏋️', t: '20 sentadillas', cuando: 'cada', texto: 'Antes de cada comida, 20 sentadillas.' },
  { id: 'flexiones', e: '💪', t: '15 flexiones', cuando: 'cada', texto: 'Antes de cada comida, 15 flexiones (o 25 con las rodillas apoyadas).' },
  { id: 'escaleras', e: '🪜', t: 'Escaleras', cuando: 'cada', texto: 'Antes de cada comida, subes de la planta principal a la de arriba y vuelves a bajar 5 veces.' },
  { id: 'paseo', e: '🚶', t: 'Paseo de 15 minutos', cuando: 'cada', texto: 'Antes de cada comida, andas 15 minutos (fuera o por casa).' },
  { id: 'saltos', e: '⭐', t: '50 saltos de tijera', cuando: 'cada', texto: 'Antes de cada comida, 50 saltos de tijera.' },
  { id: 'zancadas', e: '🦵', t: '20 zancadas', cuando: 'cada', texto: 'Antes de cada comida, 20 zancadas (10 con cada pierna).' },
  { id: 'burpees', e: '🔥', t: '10 burpees', cuando: 'cada', texto: 'Antes de cada comida, 10 burpees.' },
  { id: 'circuito', e: '🤸', t: 'Mini circuito', cuando: 'cada', texto: 'Antes de cada comida: 10 sentadillas, 10 flexiones y 20 saltos de tijera.' },
  { id: 'colada', e: '🧺', t: 'Día de colada', cuando: 'cada', texto: 'Cada comida se gana con un paso de la colada, en este orden. Sin tarea, no hay comida.',
    pasos: ['Poner una lavadora', 'Tender la ropa de esa lavadora', 'Recoger, doblar y guardar la ropa seca'] },

  // ---------- Una vez, antes de la primera comida ----------
  { id: 'cazador', e: '🏹', t: 'El cazador', cuando: 'primera', texto: 'No puedes comer nada hasta haber andado 15.000 pasos. Primero se caza, luego se come.' },
  { id: 'sherpa', e: '🏔️', t: 'El sherpa', cuando: 'primera', texto: 'Antes de la primera comida, subes de la planta principal a la de arriba y vuelves a bajar 20 veces.' },
  { id: 'explorador', e: '🧭', t: 'El explorador', cuando: 'primera', texto: 'Antes de la primera comida, sales a andar una hora seguida, sin parar.' },
  { id: 'recluta', e: '🪖', t: 'El recluta', cuando: 'primera', texto: 'Antes de la primera comida, 100 sentadillas en total (en las series que necesites).' },
  { id: 'flexiones-50', e: '🦾', t: 'Cincuenta flexiones', cuando: 'primera', texto: 'Antes de la primera comida, 50 flexiones en total (en las series que necesites).' },
  { id: 'gimnasio', e: '🏟️', t: 'Primero, el entreno', cuando: 'primera', texto: 'No comes nada hasta haber hecho tu entreno de gimnasio completo.' },
  { id: 'dormitorio', e: '🛏️', t: 'Dormitorio de revista', cuando: 'primera', texto: 'Antes de la primera comida, haces la cama y recoges tu dormitorio entero: nada por el suelo ni encima de las sillas.' },
  { id: 'bano', e: '🚽', t: 'Baño limpio', cuando: 'primera', texto: 'Antes de la primera comida, limpias el baño: lavabo, váter, ducha y espejo.' },
  { id: 'basura', e: '🗑️', t: 'Patrulla de basura', cuando: 'primera', texto: 'Antes de la primera comida, vacías todas las papeleras de casa y bajas la basura y el reciclaje al contenedor.' },
  { id: 'aspirar', e: '🧹', t: 'Planta de arriba', cuando: 'primera', texto: 'Antes de la primera comida, aspiras o barres toda la planta de arriba.' },
  { id: 'ropa', e: '👕', t: 'Ropa en su sitio', cuando: 'primera', texto: 'Antes de la primera comida, doblas y guardas toda la ropa limpia que haya en casa.' },
  { id: 'cristales', e: '🪟', t: 'Cristales', cuando: 'primera', texto: 'Antes de la primera comida, limpias por dentro y por fuera los cristales de las ventanas de tu dormitorio.' },
  { id: 'armario', e: '🚪', t: 'Armario en orden', cuando: 'primera', texto: 'Antes de la primera comida, vacías y vuelves a ordenar tu armario entero.' },
  { id: 'cochera', e: '🚗', t: 'La cochera', cuando: 'primera', texto: 'Antes de la primera comida, ordenas y barres la cochera.' },
  { id: 'coche', e: '🧽', t: 'Coche por dentro', cuando: 'primera', texto: 'Antes de la primera comida, limpias el coche por dentro: sacas los trastos y lo aspiras.' },
];
