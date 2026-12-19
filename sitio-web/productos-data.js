/* Datos de las líneas de producto del sitio (modal y páginas de ficha). Lo leen index.html y _build/generar.mjs. */
window.ACAB={'Blanco':'#eef1f3','Negro':'#1a1c1e','Natural':'#c9d0d6','Anodizado inox':'#c5bda4','Madera':'#b07a44','Gris grafito':'#474c51',
    'Transparente':'linear-gradient(135deg,#f6fafd,#dfe9f2)','Blue Green':'linear-gradient(135deg,#c9e3dd,#9ec9bf)','Acid Etched blanco':'repeating-linear-gradient(45deg,#eef1f3 0 3px,#dde3e8 3px 4px)','Acid Etched negro':'repeating-linear-gradient(45deg,#3b4148 0 3px,#545b62 3px 4px)'};
window.PRODUCTOS={
    correderas:{
      cat:'Correderas',
      intro:'Sistemas de correderas de aluminio y vidrio, de 2 a 6 hojas. Tres series según el tamaño, las prestaciones y el presupuesto de tu proyecto.',
      d3:true,
      acabados:['Blanco','Negro','Natural','Anodizado inox','Madera','Gris grafito'],
      aperturas:['2 hojas — desplazamiento opuesto','3 hojas — laterales hacia el centro y central bidireccional','4 hojas — dos pares opuestos','6 hojas — desplazamiento alterno cruzado'],
      feats:['Hasta 6 hojas','Vidrio hasta 23 mm','6 acabados','Grandes dimensiones'],
      series:[
        {id:'E200',nombre:'Corredera E200',foto:'productos/correderas/e200.jpg',
         sub:'Perfecta para residencias modernas, comercios, hoteles y oficinas que exigen estética contemporánea y rendimiento superior. Elegancia, rendimiento y seguridad.',
         ficha:[['Dimensiones máximas','2.000 × 3.100 mm (an × al)'],['Dimensiones mínimas','600 × 1.000 mm'],['Espesor de perfilería','1.4 – 2 mm'],['Acristalamiento','6 – 23 mm'],['Configuraciones','2, 3, 4 y 6 hojas']]},
        {id:'E100',nombre:'Corredera E100',foto:'productos/correderas/e100.jpg',fit:'contain',
         sub:'Diseñada para grandes dimensiones, ideal para puertas balconeras. Admite vidrios de gran espesor para mayor seguridad y prestaciones.',
         ficha:[['Dimensiones máximas','2.000 × 3.100 mm (an × al)'],['Dimensiones mínimas','620 × 1.000 mm'],['Espesor de perfilería','1.8 mm'],['Acristalamiento','6 – 23 mm'],['Configuraciones','2, 3, 4 y 6 hojas']]},
        {id:'E70',nombre:'Corredera E70',foto:'productos/correderas/e70.jpg',
         sub:'Sistema europeo de alta calidad para ventanas y puertas correderas. Elegancia y altas prestaciones: nuestro producto premium en correderas.',
         ficha:[['Dimensiones máximas','1.250 × 2.500 mm (an × al)'],['Espesor de perfilería','1.5 – 1.7 mm'],['Acristalamiento','5 – 20 mm'],['Configuraciones','2, 3, 4 y 6 hojas']]}
      ]
    },
    puertas:{
      cat:'Puertas',
      intro:'Puertas batientes de aluminio y nuestra línea Titán de alta seguridad.',
      acabados:['Blanco','Negro','Natural','Anodizado inox','Madera','Gris grafito'],
      aperturas:['1 hoja — exterior o interior, izquierda o derecha','2 hojas — apertura exterior','2 hojas — apertura interior'],
      feats:['Alta seguridad','Resistencia y durabilidad','Buen aislamiento','A medida'],
      series:[{id:'Titán',nombre:'Puerta Titán',foto:'productos/puertas/titan.jpg',fit:'contain',
        sub:'Puerta robusta y de alta seguridad, diseñada para ofrecer resistencia, durabilidad y protección, con un diseño sólido y buenos niveles de aislamiento y fiabilidad.',
        ficha:[['Dimensiones máximas','1.500 × 3.000 mm (an × al)'],['Dimensiones mínimas','620 × 2.000 mm'],['Espesor de perfilería','1.4 – 1.6 mm'],['Acristalamiento','6 – 22 mm']]}]
    },
    plegables:{
      cat:'Plegables',
      intro:'Sistema de puertas y ventanas plegables que integra interiores y exteriores con amplias aperturas.',
      acabados:['Blanco','Negro','Natural','Anodizado inox','Madera','Gris grafito'],
      aperturas:['De 3 a 10 hojas plegables','Plegado a uno o a ambos lados','Opción de puerta de paso integrada'],
      feats:['Apertura total del vano','Excelente estanqueidad','Funcionamiento fiable','Diseño elegante'],
      series:[{id:'E63',nombre:'Plegable E63',foto:'productos/plegables/e63.jpg',
        sub:'Permite amplias aperturas para integrar interiores y exteriores, con excelente estanqueidad, funcionamiento fiable y un diseño seguro, confortable y elegante.',
        ficha:[['Dimensiones máximas','850 × 3.000 mm por hoja (an × al)'],['Espesor de perfilería','1.7 mm'],['Acristalamiento','5 – 18 mm']]}]
    },
    ventanas:{
      cat:'Ventanas',
      intro:'Fabricamos ventanas de aluminio y vidrio en todos los tipos de apertura, a la medida de tu proyecto.',
      acabados:['Blanco','Negro','Natural','Anodizado inox','Madera','Gris grafito'],
      feats:['Aislamiento térmico y acústico','Vidrio templado o laminado','6 acabados','A medida'],
      tipos:[
        {n:'Oscilobatiente',img:'productos/ventanas/oscilobatiente.jpg',d:'Se abre de forma lateral como una ventana tradicional o se inclina desde arriba para ventilar sin abrirla por completo. Práctica, segura y con buen aislamiento.'},
        {n:'Oscilante soufflet',img:'productos/ventanas/soufflet.jpg',d:'Se inclina hacia el interior desde la parte superior, para ventilar de forma controlada y segura sin abrir por completo.'},
        {n:'Proyectada (abatible)',img:'productos/ventanas/proyectada.jpg',d:'Se abre hacia el exterior desde la parte inferior, quedando proyectada hacia afuera. Ventila incluso con lluvia ligera.'},
        {n:'Batiente',img:'productos/ventanas/batiente.jpg',d:'Gira sobre bisagras laterales, como una puerta, para una apertura total. Excelente ventilación y fácil limpieza del vidrio.'},
        {n:'Corredera',img:'productos/ventanas/corredera.jpg',d:'Se desplaza horizontalmente sobre una guía. Ideal cuando no hay espacio para abrir hacia dentro o fuera.'},
        {n:'Paño fijo',img:'productos/ventanas/fijo.jpg',d:'Elemento acristalado que no se abre; aporta luz natural, visibilidad y estética como cerramiento.'}
      ]
    },
    muros:{
      cat:'Muros cortina & Fachadas',
      intro:'Muros cortina y fachadas acristaladas a gran escala, para grandes superficies y esquinas.',
      acabados:['Blanco','Negro','Natural','Anodizado inox','Madera','Gris grafito'],
      feats:['Grandes superficies','Esquinas acristaladas','Rejillas de ventilación','Paneles a medida'],
      series:[{id:'Muro cortina',nombre:'Muro cortina',foto:'productos/muro-cortina/muro.jpg',
        sub:'Sistema de fachada acristalada a gran escala, con montantes de aluminio y paneles de vidrio, ideal para grandes superficies y esquinas.',
        ficha:[['Sistema','Muro cortina de aluminio y vidrio'],['Montantes','Verticales y horizontales'],['Paneles','Vidrio translúcido, cristal de color o imitando puerta'],['Ventilación','Rejillas verticales y horizontales'],['Aplicación','Grandes superficies y esquinas acristaladas']]}]
    },
    mamparas:{
      cat:'Vidrios & Mamparas',
      intro:'Paños fijos, mamparas y divisiones de vidrio templado, fabricados a la medida.',
      feats:['Vidrio templado','Sin marco o con moldura','Herrajes negro o cromado','A medida'],
      series:[{id:'Mamparas',nombre:'Vidrios & Mamparas',foto:'obras/mamparas/03.jpg',
        sub:'Paños fijos, mamparas y divisiones en vidrio templado de seguridad, con fijación por conectores o moldura perimetral.',
        ficha:[['Tipo','Paños fijos, mamparas y divisiones'],['Vidrio','Templado de seguridad'],['Espesores','3/8" (10 mm) y 1/2" (12 mm)'],['Tintes de vidrio','Natural, negro, azul, esmerilado, reflectivo'],['Fijación','Conectores o moldura perimetral'],['Herrajes','Negro o cromado']]}]
    },
    ducha:{
      cat:'Vidrio de ducha',
      intro:'Cerramientos de ducha en vidrio templado: fijos, puertas y deslizantes.',
      feats:['Vidrio templado','Fijo · puerta · deslizante','Sin marco','Herrajes a elegir'],
      series:[{id:'Ducha',nombre:'Vidrio de ducha',foto:'obras/mamparas/01.jpg',
        sub:'Cerramientos templados a la medida: paneles fijos, puertas abisagradas y hojas deslizantes, con o sin marco.',
        ficha:[['Configuraciones','Fijo, puerta abisagrada, deslizante'],['Vidrio','Templado de seguridad'],['Espesores','3/8" (10 mm) y 1/2" (12 mm)'],['Fijación','Conectores o moldura (perfil U)'],['Herrajes','Bisagras, tirador y cerraduras'],['Acabado de herraje','Negro o cromado']]}]
    },
    barandas:{
      cat:'Barandas',
      intro:'Barandas de vidrio con pasamanos de aluminio para balcones, escaleras y terrazas.',
      feats:['Vidrio templado o laminado','Pasamanos de aluminio','Fijación empotrada o con pinzas','Interior y exterior'],
      series:[{id:'Barandas',nombre:'Barandas de vidrio',foto:'obras/barandas-de-vidrio/08.jpg',
        sub:'Barandas de vidrio de seguridad con pasamanos de aluminio, ideales para balcones, escaleras, terrazas y piscinas.',
        ficha:[['Tipo','Baranda de vidrio con o sin pasamanos'],['Vidrio','Templado o laminado de seguridad'],['Espesor','1/2" (12 mm) templado · laminado'],['Fijación','Empotrada, con pinzas/conectores o perfil base'],['Pasamanos','Aluminio (opcional)'],['Aplicación','Balcones, escaleras, terrazas, piscinas']]}]
    },
    shutters:{
      cat:'Shutters',
      intro:'Shutters a la medida para el control de luz, ventilación y privacidad.',
      feats:['Motorizado o manual','Control solar y privacidad','Larga vida útil','A medida'],
      series:[{id:'Shutters',nombre:'Shutters a la medida',foto:'productos/shutters/shutters.jpg',
        sub:'Solución moderna y elegante para el control de luz, ventilación y privacidad. Materiales resistentes y duraderos, en sistema motorizado o manual.',
        ficha:[['Operación','Motorizado o manual'],['Función','Control de luz, ventilación y privacidad'],['Material','Resistente, de larga vida útil'],['Aplicación','Residencial y comercial'],['Fabricación','A la medida']]}]
    },
    cortinas:{
      cat:'Cortinas & rollers',
      intro:'Cortinas y sistemas de control de luz a la medida. Todas en translúcido o blackout, con accionamiento manual o motorizado.',
      feats:['Manual o motorizado','Translúcido o blackout','100% a medida','Materiales premium'],
      tipos:[
        {n:'Rollers',img:'productos/cortinas/rollers.jpg',d:'Cortinas enrollables, la solución de sombreado más popular. Diseño moderno y versátil, en translúcido o blackout.'},
        {n:'Cortinas Zebra',img:'productos/cortinas/zebra.jpg',d:'Doble capa con franjas opacas y translúcidas; ajusta la luz y la privacidad al ángulo deseado.'},
        {n:'Ondas perfectas',img:'productos/cortinas/ondas.jpg',d:'Ripple fold: un panel continuo con caída en "S" perfectamente alineada, sin fruncidos.'},
        {n:'Roman Shades',img:'productos/cortinas/roman.jpg',d:'Se pliegan en secciones horizontales suaves al subir; elegantes y decorativas.'},
        {n:'Venecianas',img:'productos/cortinas/venecianas.jpg',d:'Lamas orientables hasta 90° para regular luz y privacidad. En madera, PVC o aluminio.'},
        {n:'Verticales',img:'productos/cortinas/verticales.jpg',d:'Lamas verticales orientables, ideales para grandes ventanales y puertas corredizas.'},
        {n:'Perma (exterior)',img:'productos/cortinas/perma.jpg',d:'Cortinas para exterior con cable o gancho, resistentes a la brisa; para terrazas y balcones.'}
      ]
    },
    toldos:{
      cat:'Toldos',
      intro:'Toldos para exteriores, con opciones de automatización y sensores de sol y viento.',
      feats:['Automatizables','Sensores de sol y viento','Gran salida','Para exteriores'],
      tipos:[
        {n:'Toldo retráctil',img:'productos/toldos/retractil.jpg',d:'Se inclina de 0° a 90°, con salida de hasta 3.60 m. Automatizable con sensores de sol y viento.'},
        {n:'Toldo pergolado',img:'productos/toldos/pergolado.jpg',d:'Tipo pérgola: refugio elegante que amplía el espacio útil al aire libre.'},
        {n:'Toldo punto recto',img:'productos/toldos/puntorecto.jpg',d:'Brazo ajustable que modifica el ángulo con precisión; ideal entre paredes.'}
      ]
    },
    paneles:{
      cat:'Paneles PVC',
      intro:'Paneles decorativos en PVC para revestimiento de interiores, resistentes a la humedad.',
      feats:['Resistente a la humedad','Fácil instalación','Variedad de diseños','Bajo mantenimiento'],
      muestras:[{n:'Blanco',img:'productos/paneles-pvc/colores/p01.jpg'},{n:'Beige',img:'productos/paneles-pvc/colores/p02.jpg'},{n:'Beige textura',img:'productos/paneles-pvc/colores/p03.jpg'},{n:'Pino',img:'productos/paneles-pvc/colores/p04.jpg'},{n:'Caoba',img:'productos/paneles-pvc/colores/p05.jpg'},{n:'Marrón',img:'productos/paneles-pvc/colores/p06.jpg'},{n:'Verde aqua',img:'productos/paneles-pvc/colores/p07.jpg'},{n:'Azul lino',img:'productos/paneles-pvc/colores/p08.jpg'},{n:'Gris',img:'productos/paneles-pvc/colores/p09.jpg'},{n:'Gris grafito',img:'productos/paneles-pvc/colores/p10.jpg'},{n:'Negro',img:'productos/paneles-pvc/colores/p11.jpg'},{n:'Ext. madera',img:'productos/paneles-pvc/colores/p12.jpg'},{n:'Ext. negro',img:'productos/paneles-pvc/colores/p13.jpg'},{n:'Gris mármol',img:'productos/paneles-pvc/colores/p14.jpg'},{n:'Gris mármol claro',img:'productos/paneles-pvc/colores/p15.jpg'},{n:'Gris oscuro',img:'productos/paneles-pvc/colores/p16.jpg'}],
      series:[{id:'Paneles',nombre:'Paneles PVC',foto:'productos/paneles-pvc/panel.jpg',
        sub:'Paneles decorativos en PVC para revestimiento de interiores. Diseño versátil, fácil instalación y excelente durabilidad; resistentes a la humedad y al moho.',
        ficha:[['Tipos','Acanalado 3 y 4 vías, bicolor, muralla, imitación mármol'],['Colores','Madera, gris, negro, blanco, mármol y más'],['Medidas','16, 20 y 22 cm × 290 cm'],['Resistencia','A la humedad y al moho'],['Aplicación','Revestimiento de interiores (muralla también exterior)']]}]
    },
    pisos:{
      cat:'Pisos PVC',
      intro:'Pisos vinílicos imitación madera: la calidez de la madera con la resistencia del PVC.',
      feats:['Apariencia realista','Resistente a la humedad','Instalación rápida','Más durable que la madera'],
      muestras:[{n:'Roble',img:'productos/pisos-pvc/colores/f01.jpg'},{n:'Pino',img:'productos/pisos-pvc/colores/f02.jpg'},{n:'Caoba',img:'productos/pisos-pvc/colores/f03.jpg'},{n:'Canela',img:'productos/pisos-pvc/colores/f04.jpg'},{n:'Gris madera',img:'productos/pisos-pvc/colores/f05.jpg'},{n:'Negro ébano',img:'productos/pisos-pvc/colores/f06.jpg'},{n:'Blanco text.',img:'productos/pisos-pvc/colores/f07.jpg'},{n:'Canela ext.',img:'productos/pisos-pvc/colores/f08.jpg'},{n:'Caoba ext.',img:'productos/pisos-pvc/colores/f09.jpg'}],
      series:[{id:'Pisos',nombre:'Pisos PVC imitación madera',foto:'productos/pisos-pvc/pisos.jpg',
        sub:'Pisos en PVC y vinil imitación madera: la estética cálida de la madera natural con la resistencia y practicidad de los materiales modernos.',
        ficha:[['Tipo','Vinílico imitación madera'],['Colores','Roble, pino, caoba, canela, gris, ébano, blanco y más'],['Medidas','19 × 122 cm; exterior 15 × 290 cm'],['Resistencia','A la humedad y al desgaste'],['Aplicación','Interior y exterior']]}]
    },
    espejos:{
      cat:'Espejos & decoración',
      intro:'Espejos y estructuras decorativas de alta calidad, con y sin iluminación.',
      feats:['Con o sin iluminación','Diseños a medida','Acabados precisos','A medida'],
      series:[{id:'Espejos',nombre:'Espejos & decoración',foto:'productos/espejos/espejo.jpg',
        sub:'Espejos y estructuras decorativas de alta calidad, combinando diseño, funcionalidad y acabados precisos, para realzar espacios residenciales y comerciales.',
        ficha:[['Tipos','Con iluminación, lisos, con diseño y estructuras decorativas'],['Iluminación','Con o sin luz LED'],['Diseño','Formas y grabados a la medida'],['Acabados','Precisos, de alta calidad'],['Aplicación','Residencial y comercial']]}]
    },
    estructuras:{
      cat:'Estructuras en aluminio',
      intro:'Soluciones estructurales modernas y resistentes en tubo de aluminio de alta calidad.',
      feats:['Alta resistencia','Resistente a la intemperie','Ligero','Bajo mantenimiento'],
      series:[{id:'Estructuras',nombre:'Estructuras en aluminio',foto:'productos/estructuras/estructura.jpg',
        sub:'Soluciones estructurales modernas y resistentes, fabricadas con tubos de aluminio de alta calidad, para proyectos residenciales y comerciales.',
        ficha:[['Material','Tubo de aluminio de alta calidad'],['Resistencia','Alta; a la corrosión y la intemperie'],['Peso','Ligero, de fácil instalación'],['Mantenimiento','Bajo'],['Aplicación','Residencial y comercial, interior y exterior']]}]
    },
    'cf-slide':{
      cat:'Corredera de cristal · ClaroFlex',
      intro:'Corredera de cristal sin montantes: los paneles se deslizan y se recogen a un lado, dejando el vano totalmente despejado. El peso se apoya en el carril inferior para máxima estabilidad y seguridad.',
      feats:['Altura hasta 3.300 mm','Peso hasta 150 kg/panel','Aislamiento 5,6 W/m²K','Garantía 5 años'],
      aperturas:['Apertura lateral — a izquierda o derecha','Apertura central — hacia ambos lados','Configuración en ángulo a 90°','Número de paneles ilimitado (con extensiones)'],
      series:[{id:'Slide',nombre:'Corredera Slide',foto:'productos/claroflex/slide.jpeg',
        sub:'Sistema de corredera de cristal sin montantes verticales, para cerrar terrazas y balcones con la máxima transparencia. Carro de rodadura de alta calidad y funcionamiento sin mantenimiento.',
        ficha:[['Altura máxima','3.300 mm'],['Peso máx. por panel','150 kg'],['Aislamiento térmico','5,6 W/m²K'],['Aislamiento acústico','34 dB'],['Estanqueidad al aire','Clase 2'],['Vidrio','Templado o laminado de seguridad'],['Garantía','5 años']]}]
    },
    'cf-pivot':{
      cat:'Cortina de cristal · ClaroFlex',
      intro:'Cortina de cristal cuyos paneles pivotan y se apilan a un lado, dejando el vano abierto por completo. Sin taladros en el vidrio y sin rodamientos que mantener.',
      feats:['Altura hasta 3.200 mm','Hasta 18 paneles','Giro 90°–270°','Vidrio sin taladros'],
      aperturas:['Deslizan a derecha, izquierda o ambos lados','Apertura hacia el interior o el exterior','Giro de paneles de 90° hasta 270°','Tramos en ángulo y estructuras circulares'],
      series:[{id:'Pivot',nombre:'Cortina de Cristal Pivot',foto:'productos/claroflex/pivot.jpeg',
        sub:'Sistema de cristal que se pliega y apila a un lado, ideal para terrazas, balcones y locales comerciales. Perfiles de aluminio y componentes de calidad europea.',
        ficha:[['Altura máxima','3.200 mm'],['Ancho de panel','350 – 800 mm'],['Paneles por apertura','hasta 18'],['Giro de paneles','90° – 270°'],['Vidrio','Templado y/o laminado, sin taladros'],['Garantía','5 años']]}]
    },
    'cf-duo':{
      cat:'Cortina de cristal con cámara · ClaroFlex',
      intro:'Cortina de cristal con doble acristalamiento (vidrio de cámara): los paneles se deslizan y se recogen a un lado, con apertura de cierre lateral de 180°. La cámara de aire aporta el mejor aislamiento térmico y acústico de la gama.',
      feats:['Altura hasta 2.600 mm','Vidrio de cámara hasta 28 mm','Aislamiento acústico 32 dB','Cierre lateral 180°'],
      aperturas:['Apertura con cierre lateral de 180°','Se recogen a la derecha, izquierda o ambos lados','Paneles giran por esquinas de 90° o 270°','Terminación sobre suelo o embutida'],
      series:[{id:'Duo',nombre:'Cristal Duo',foto:'productos/claroflex/duo.jpeg',
        sub:'Cortina de cristal con doble acristalamiento para el mejor confort térmico y acústico. Apertura con cierre lateral de serie, personalizable según el color elegido.',
        ficha:[['Altura máxima','2.600 mm'],['Ancho de panel','400 – 800 mm'],['Paneles por apertura','hasta 14'],['Vidrio de cámara','hasta 28 mm (16/18/20 mm)'],['Aislamiento acústico','32 dB'],['Permeabilidad al aire','Clase 3'],['Estanqueidad al agua','Clase 5A'],['Peso máx. por panel','45 kg']]}]
    },
    lamas:{
      cat:'Ventanas de seguridad · Security Lamas',
      intro:'Lamas de cristal laminado resistente a impacto sobre marco de aluminio, con fijación de acero inoxidable. Protegen la vivienda sin rejas y conservan la vista, la luz y la ventilación. Los operadores quedan por el interior.',
      feats:['Cristal laminado 7/16″','Seguridad sin rejas','Operación por el interior','Modelo egress (salida de emergencia)'],
      aperturas:['Medidas estándar de 24″, 30″ y 36″ de ancho, o a la medida del hueco','1 o 2 operadores por sección, según el alto','Modelo egress: la hoja completa abre sobre bisagras, con 2 pestillos','Puerta de aluminio con lamas (P1) para accesos'],
      acabadosLbl:'Acabados de cristal',
      acabados:['Transparente','Blue Green','Acid Etched blanco','Acid Etched negro'],
      paginasTitulo:'Ficha técnica · Ventanas Security Lamas',
      paginas:['productos/lamas/ficha-01.jpg','productos/lamas/ficha-02.jpg','productos/lamas/ficha-03.jpg','productos/lamas/ficha-04.jpg','productos/lamas/ficha-05.jpg','productos/lamas/ficha-06.jpg','productos/lamas/ficha-07.jpg','productos/lamas/ficha-08.jpg','productos/lamas/ficha-09.jpg','productos/lamas/ficha-10.jpg','productos/lamas/ficha-11.jpg'],
      paginasCaps:['Portada y especificaciones generales','Resumen técnico de los 7 modelos','Modelos A y B','Modelos C y D','Modelo E · ventana egress','Puertas P1 y P2','Componentes del sistema de lamas','Dibujos de piezas 1–4','Dibujos de piezas 5–8','Dibujos de piezas 9–12','Funcionamiento, acabados y ensamble'],
      series:[
        {id:'A',nombre:'Modelo A · Ventana sencilla',foto:'productos/lamas/modelo-a.svg',
         sub:'Ventana de lamas de altura completa, en una hoja. La medida más usada en habitaciones y salas.',
         ficha:[['Hueco terminado','76.8 × 157.5 cm (30 ¼″ × 62″)'],['Marco','76.2 × 157.0 cm (30″ × 61 ¹³⁄₁₆″)'],['Cristal','Laminado resistente a impacto 7/16″ (11.1 mm)'],['Operación','2 operadores al interior'],['Fijación','Cabezal 2 · antepecho 2 · jambas 5 + 5, tornillo #12 × 3″ inox']]},
        {id:'B',nombre:'Modelo B · Ventana doble',foto:'productos/lamas/modelo-b.svg',
         sub:'Dos hojas de lamas unidas por una jamba central, para vanos anchos sin perder ventilación.',
         ficha:[['Hueco terminado','153.0 × 157.5 cm (60 ¼″ × 62″)'],['Marco','Dos hojas de 76.2 × 157.0 cm'],['Cristal','Laminado resistente a impacto 7/16″ (11.1 mm)'],['Operación','2 operadores por hoja, al interior'],['Fijación','Cabezal 2 · antepecho 2 · jambas exteriores 5 + 5']]},
        {id:'C',nombre:'Modelo C · Ventana media',foto:'productos/lamas/modelo-c.svg',
         sub:'Misma anchura que el modelo A con altura media, para antepechos más altos.',
         ficha:[['Hueco terminado','76.8 × 142.2 cm (30 ¼″ × 56″)'],['Marco','76.2 × 141.8 cm (30″ × 55 ¹³⁄₁₆″)'],['Cristal','Laminado resistente a impacto 7/16″ (11.1 mm)'],['Operación','2 operadores al interior'],['Fijación','Cabezal 2 · antepecho 2 · jambas 5 + 5']]},
        {id:'D',nombre:'Modelo D · Ventana baja',foto:'productos/lamas/modelo-d.svg',
         sub:'Ventana baja con un solo operador, ideal para baños, cocinas y ventilación alta.',
         ficha:[['Hueco terminado','76.8 × 81.3 cm (30 ¼″ × 32″)'],['Marco','76.2 × 80.8 cm (30″ × 31 ¹³⁄₁₆″)'],['Cristal','Laminado resistente a impacto 7/16″ (11.1 mm)'],['Operación','1 operador al interior'],['Fijación','Cabezal 2 · antepecho 2 · jambas 2 + 2']]},
        {id:'E',nombre:'Modelo E · Ventana egress',foto:'productos/lamas/modelo-e.svg',
         sub:'La hoja completa abre sobre bisagras para servir como salida de emergencia. Dos pestillos la mantienen cerrada y asegurada; las lamas operan igual que en los demás modelos.',
         ficha:[['Hueco terminado','76.8 × 157.5 cm (30 ¼″ × 62″)'],['Marco','76.2 × 157.0 cm · tubos 1″ × 1″ y 1″ × 4″'],['Bisagras','Mariposa 4″ × 3″, acero inoxidable'],['Cierre','2 pestillos'],['Operación','2 operadores al interior'],['Fijación','Cabezal 2 · antepecho 2 · jambas 5 + 5']]},
        {id:'P1',nombre:'Puerta P1 · Aluminio con lamas',foto:'productos/lamas/modelo-p1.svg',
         sub:'Puerta de aluminio con lamas de cristal y esquineros de bloqueo en las cuatro esquinas del marco. La manija se elige aparte.',
         ficha:[['Hueco','100.3 × 243.8 cm (39 ½″ × 96″)'],['Marco','99.1 × 243.2 cm (39″ × 95 ¾″)'],['Manija','A 106.7 y 94.0 cm del piso terminado (no incluida)'],['Cristal','Laminado resistente a impacto 7/16″ (11.1 mm)'],['Fijación','Cabezal 2 · jambas 5 + 5']]}
      ]
    }
  };
