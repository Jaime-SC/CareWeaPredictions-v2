# CareWeaPredictions v2 — Plan maestro (la biblia)

> Este documento manda. Toda tarea del proyecto sale de una fase de aquí.
> Si algo cambia (decisión, librería, alcance), se actualiza este archivo **antes** de escribir código.

**Objetivo:** rehacer el frontend de CareWeaPredictions desde cero con una identidad visual nueva y
animada, que funcione en **Windows y Android**, manteniendo el backend (API routes + motor de
predicción) y la misma base de datos **Neon PostgreSQL** con todo el historial.

**Repo:** `github.com/Jaime-SC/CareWeaPredictions-v2` (público), en producción en
https://careweapredictions-v2.vercel.app (Vercel Hobby, equipo LCW, región `gru1`). El v1
`Jaime-SC/CareWeaPredictions` está archivado desde el 2026-12-02, con un aviso de legacy en el README.

---

## Reglas permanentes

1. **Autoría:** en commits, PRs y archivos solo aparece **Jaime-SC**. Nunca `Co-Authored-By`,
   "Generated with Claude Code" ni ninguna atribución a IA.
2. **Ponytail:** escalera YAGNI → reutilizar → stdlib → plataforma → dependencia instalada →
   one-liner → código mínimo. Nunca recortar validación, seguridad ni accesibilidad.
3. **Una librería por propósito.** Si dos hacen lo mismo, gana la más vistosa que encaje
   con el stack (ver tabla de decisiones). Añadir una librería nueva = actualizar la tabla.
4. **Backend congelado por defecto:** `app/api/**`, `lib/**`, `prisma/**` se portan tal cual.
   Cambios al backend solo si la fase lo pide explícitamente o hay un bug.
5. **Neon compartida:** la v2 lee y escribe la **misma** base. Ninguna migración destructiva
   sin aprobación explícita. Nunca correr scripts que escriban en la BD como "test".
6. **Animación con propósito:** toda animación respeta `prefers-reduced-motion` y no bloquea
   la interacción (>150 ms de espera visible = mal).
7. **Mobile-first real:** cada pantalla se diseña y prueba primero en 390×844 (Android) y luego
   en escritorio 1440×900 (Windows).
8. **Definición de "hecho" por pantalla:** funciona con datos reales de Neon, pasa
   Playwright en desktop + Android, pasa `impeccable detect`, sin errores de lint/tsc.

---

## Stack y decisiones de librerías

| Necesidad | Elegida | Descartada / nota |
|---|---|---|
| Framework | **Next.js 16 (App Router) + React 19 + TypeScript** | Se mantiene: el backend ya es Next API routes |
| Estilos | **Tailwind CSS 4** + tokens CSS | — |
| Primitivas UI | **shadcn/ui** (CLI + registries) | Base común de todas las librerías elegidas |
| Motor de animación | **Motion** (`motion`, `motion/react`) | **Anime.js descartada:** redundante con Motion; Motion es React-first y es la base de Magic UI, SmoothUI, Kokonut y Bklit. `framer-motion` del v1 se reemplaza por `motion` |
| Componentes animados | **Magic UI + Kokonut UI** (registries shadcn); SmoothUI registrado | Se elige **un componente por propósito** (tabla abajo). F1: SmoothUI queda registrado pero sin componentes elegidos |
| unlumen UI | **Descartada (F1)** | Se instala por registry (`@unlumen-ui`) y su repo de docs es MIT, pero el índice shadcn la marca *degraded* y duplica Dock/theme toggle/dígitos; el skeleton lo cubre `Skeleton` de shadcn |
| Micro-interacciones sueltas | **Uiverse.io** (copiar y portar a Tailwind + tokens) | Solo loaders/checkbox/toggles que no existan en los registries. Verificar licencia de cada pieza |
| Gráficos | **Bklit UI** (d3 + Motion, registry shadcn) | **Recharts descartado** (redundante) |
| Iconos | **Lucide** (`lucide-react`, ISC, gratis) + **lucide-animated** (MIT, registry `@lucide-animated`) | F1: lucide-animated solo para íconos que animan por estado o en navegación (Dock/barra inferior, confirmación, liquidando); el resto, `lucide-react` estático |
| Tema claro/oscuro | **next-themes** (oscuro por defecto) | — |
| Transiciones de página | **`<ViewTransition>` de React** (App Router, sin flag) en `app/template.tsx` | F2: gana a `AnimatePresence`, que necesita congelar el router para animar la salida. Clase `.page`: sale en 150 ms, entra en 240 ms, sin bloquear clics |
| Validación de respuestas en el cliente | **zod** (ya instalada) | F2: el header valida `/api/bankroll` y `/api/quota` antes de mostrar nada |
| PWA | **`app/manifest.ts` nativo de Next**, sin service worker | **F2: Serwist descartado, sin modo offline.** Chromium ya no exige service worker para instalar (`beforeinstallprompt` dispara sin él). Picks, cuotas y bankroll son datos vivos: mostrarlos cacheados sin conexión podría llevar a apostar con información vieja. Se revisa solo si aparece un caso de uso real |
| App nativa | **Tauri 2** (Windows .msi + Android .apk) en F12 | Requiere instalar Rust + Android SDK/NDK |
| Tests e2e | **Playwright** (`@playwright/test`) proyectos Desktop Edge + Pixel 7 | Agente: `@playwright/cli` con skills. F6: Chromium empaquetado con el viewport y UA de Edge (mismo motor Blink), contra un build de producción con fixtures |
| Accesibilidad automática | **`@axe-core/playwright`** (F6, devDependency) | Nada instalado la cubría: `axe-core` venía suelto como dependencia transitiva, sin integración con Playwright. Lighthouse no corre `label-content-name-mismatch` |
| Mapa del código | **Graphify** (`graphifyy`, skill de proyecto) | Para navegar el backend sin re-leer todo |
| Calidad de diseño | **Impeccable** (`npx impeccable`, skill) | `PRODUCT.md`, `DESIGN.md`, `impeccable detect` en CI |
| Disciplina de código | **Ponytail** (plugin `ponytail@ponytail`) | `/ponytail-audit` al cierre de cada fase |

### Asignación de componentes animados (un propósito → un componente)

| Propósito | Componente | Origen |
|---|---|---|
| Números que cambian (cuotas, bankroll, ROI) | Number Flow | **`@number-flow/react`** directo (F1: el `number-flow` de SmoothUI es un stepper de enteros 0–999 con botones; la librería que lo inspira hace el morph con `Intl`, decimales y CLP). Gana a Number Ticker de Magic UI |
| Pick destacado / tarjeta hero | Border Beam | Magic UI (F1: Magic Card descartada; spotlight + beam recargaban el hero) |
| Fondo del hero / pantallas vacías | Background Paths | Kokonut UI |
| Registrar apuesta (confirmación) | Slide to Confirm | Kokonut UI |
| Métricas de readiness (CLV, yield, hit rate) | Apple Activity Card (anillos) | Kokonut UI — cada anillo = muestra liquidada vs la necesaria; el valor va al lado |
| Probabilidad de un pick | `ProbabilityBar` (propio, Motion) | F1: Liquid Gauge descartado: se leía como "tanque lleno"; la barra dibuja la brecha modelo vs implícita, que es el value |
| Selector de stake / fecha en móvil | Wheel Picker | Kokonut UI |
| Notificaciones de estado (liquidando, cuota API) | Status Island | Kokonut UI (F1: la Dynamic Island de SmoothUI es una demo con llamada/música fija y un `setInterval` dentro de `useMemo`) |
| Cinta de partidos del día | Marquee | Magic UI |
| Cambio de tema | Animated Theme Toggler (View Transitions) | Magic UI |
| Barra de navegación escritorio | Dock | Magic UI |
| Gráficos (bankroll, yield por mercado) | Line Chart + Bar Chart | Bklit UI |
| Carga (skeleton) | Skeleton | shadcn/ui |
| Estado de apuesta (ganado/perdido/pendiente/nulo) | Badge + tokens `won/lost/pending/void` | shadcn/ui |

Cualquier cambio a esta tabla se decide en F1 con `/impeccable critique` sobre la página `/lab`.

---

## Paleta y tokens (60 / 30 / 10)

| Rol | Color | Uso |
|---|---|---|
| Principal (60 %) | `#1B4532` | Superficies, fondos de marca, navegación |
| Secundario (30 %) | `#FFFBFC` | Texto en modo oscuro, fondo en modo claro |
| Énfasis (10 %) | `#EE4129` | CTA, pick del día, alertas, foco |

**Modo oscuro (principal):** fondo `#0B1C14` → superficies derivadas de `#1B4532`, texto `#FFFBFC`,
énfasis `#EE4129`. **Modo claro:** fondo `#FFFBFC`, superficies y navegación en `#1B4532`, énfasis igual.

**Contraste WCAG medido (obligatorio respetarlo):**

| Par | Ratio | Veredicto |
|---|---|---|
| `#FFFBFC` sobre `#1B4532` | 10.52 | ✅ AA/AAA texto normal |
| `#EE4129` sobre `#0B1C14` | 4.56 | ✅ AA texto normal |
| `#FFFBFC` sobre `#EE4129` | 3.77 | ⚠️ solo texto grande/negrita (≥ 18.66 px bold) |
| `#EE4129` sobre `#1B4532` | 2.79 | ❌ prohibido para texto |
| `#FFFBFC` sobre `#D63A24` | 4.56 | ✅ variante `accent-strong` para botones con texto normal |

**Estados semánticos (F1):** tokens `won` / `lost` / `pending` / `void` + señales `value` / `risk`
en `app/globals.css`. `lost` es un arcilla apagado (`#D3A19A` oscuro / `#8E4A43` claro), nunca el
rojo de CTA. Los badges van siempre con ícono + palabra + tinte al 14 %.

**Pares de tokens (F1), verificados por `scripts/verify-contrast.ts` (parte de `npm run verify`;
mínimo 4.5 para texto, 3 para `ring`):**

| Par (token sobre token) | Oscuro | Claro |
|---|---|---|
| `foreground` sobre `background` | #fffbfc / #0b1c14 → 17.18 | #10261b / #fffbfc → 15.56 |
| `foreground` sobre `card` | #fffbfc / #12301f → 13.93 | #10261b / #ffffff → 15.97 |
| `foreground` sobre `muted` | #fffbfc / #163a27 → 12.26 | #10261b / #f3eeee → 13.90 |
| `muted-foreground` sobre `background` | #b3c4b9 / #0b1c14 → 9.67 | #4c5e54 / #fffbfc → 6.74 |
| `muted-foreground` sobre `card` | #b3c4b9 / #12301f → 7.84 | #4c5e54 / #ffffff → 6.92 |
| `muted-foreground` sobre `muted` | #b3c4b9 / #163a27 → 6.90 | #4c5e54 / #f3eeee → 6.02 |
| `primary-foreground` sobre `primary` | #fffbfc / #d63a24 → 4.56 | #fffbfc / #d63a24 → 4.56 |
| `secondary-foreground` sobre `secondary` | #fffbfc / #1b4532 → 10.52 | #fffbfc / #1b4532 → 10.52 |
| `ring` sobre `background` | #ee4129 / #0b1c14 → 4.56 | #d63a24 / #fffbfc → 4.56 |
| `ring` sobre `card` | #ee4129 / #12301f → 3.69 | #d63a24 / #ffffff → 4.68 |
| `won` sobre `background` | #5bd68a / #0b1c14 → 9.60 | #17703f / #fffbfc → 5.97 |
| `won` sobre `card` | #5bd68a / #12301f → 7.78 | #17703f / #ffffff → 6.13 |
| `won` sobre `won (tinte 14 %)` | #5bd68a / #1c472e → 5.74 | #17703f / #dfebe4 → 5.00 |
| `lost` sobre `background` | #d3a19a / #0b1c14 → 7.84 | #8e4a43 / #fffbfc → 6.37 |
| `lost` sobre `card` | #d3a19a / #12301f → 6.36 | #8e4a43 / #ffffff → 6.54 |
| `lost` sobre `lost (tinte 14 %)` | #d3a19a / #2d4030 → 4.95 | #8e4a43 / #efe6e5 → 5.33 |
| `pending` sobre `background` | #e9c46a / #0b1c14 → 10.56 | #7a5a00 / #fffbfc → 6.22 |
| `pending` sobre `card` | #e9c46a / #12301f → 8.56 | #7a5a00 / #ffffff → 6.38 |
| `pending` sobre `pending (tinte 14 %)` | #e9c46a / #30452a → 6.25 | #7a5a00 / #ece8db → 5.21 |
| `void` sobre `background` | #a3b5aa / #0b1c14 → 8.19 | #56685e / #fffbfc → 5.78 |
| `void` sobre `card` | #a3b5aa / #12301f → 6.64 | #56685e / #ffffff → 5.94 |
| `void` sobre `void (tinte 14 %)` | #a3b5aa / #264332 → 5.05 | #56685e / #e7eae8 → 4.90 |
| `value` sobre `background` | #7cc8f2 / #0b1c14 → 9.58 | #0b6590 / #fffbfc → 6.24 |
| `value` sobre `card` | #7cc8f2 / #12301f → 7.76 | #0b6590 / #ffffff → 6.41 |
| `value` sobre `value (tinte 14 %)` | #7cc8f2 / #21453d → 5.75 | #0b6590 / #dde9ef → 5.18 |
| `risk` sobre `background` | #f4a261 / #0b1c14 → 8.56 | #a4500f / #fffbfc → 5.48 |
| `risk` sobre `card` | #f4a261 / #12301f → 6.94 | #a4500f / #ffffff → 5.63 |
| `risk` sobre `risk (tinte 14 %)` | #f4a261 / #324028 → 5.36 | #a4500f / #f2e6dd → 4.59 |

---

## Fases

**Objetivo del plan:** ganar dinero de forma verificable. El éxito se mide con CLV positivo sostenido y ROI real
sobre un bankroll registrado. Lo que no aporta a eso va después.

Cada fase termina con: commit(s) en `main` firmados por Jaime-SC, `docs/PLAN.md` actualizado
(checklist marcado) y una nota de cierre en la sección **Bitácora**.

### F0 — Fundaciones ✅
- [x] Crear `CareWeaPredictions-v2` con el backend limpio del v1 (API, lib, prisma, scripts, config, data)
- [x] Reglas del proyecto en `CLAUDE.md` + este plan
- [x] Instalar skills de proyecto: Impeccable, Graphify, Playwright CLI; Ponytail como plugin de usuario
- [x] Dependencias base: `motion`, `next-themes`, `lucide-react`; quitar `framer-motion`, `recharts`
- [x] Tokens de color 60/30/10 en `app/globals.css`, modo oscuro por defecto
- [x] Shell mínimo (layout + página de inicio provisional) para que `npm run build` pase
- [x] CI en GitHub Actions: `tsc`, `lint`, build y verify-scripts offline
- [x] Publicar en GitHub (público)

### F1 — Sistema de diseño ✅
- [x] `/impeccable init` → `PRODUCT.md`; `/impeccable document` → `DESIGN.md`
- [x] Tipografía (display + texto + números tabulares), escala, radios, sombras, ritmo de espaciado
- [x] Tokens de movimiento: duraciones, springs, easing; soporte `prefers-reduced-motion`
- [x] Tokens semánticos de estado (ganado/perdido/pendiente/nulo, value, riesgo)
- [x] Inicializar shadcn y registrar `@magicui`, `@smoothui`, `@kokonutui`, `@bklit`
- [x] Evaluar unlumen UI y lucide-animated; cerrar la tabla de asignación
- [x] Página `/lab` (solo dev) con todos los componentes elegidos en ambos temas
- [x] `/impeccable critique` + `impeccable detect` sobre `/lab` sin hallazgos graves

### F2 — Shell de la aplicación + PWA ✅
- [x] Layout adaptativo: **Dock** en escritorio (Windows), **barra inferior** en Android
- [x] Transiciones entre páginas (Motion `AnimatePresence` / View Transitions)
- [x] Toggle de tema animado, persistencia, sin flash al cargar
- [x] Header con bankroll (Number Flow) + cuota API-Football (Status Island)
- [x] PWA: `manifest.ts`, iconos maskable, `theme_color` = `#1B4532`, prompt de instalación
- [x] Decidir si hace falta offline (Serwist) — registrar decisión aquí: **no** (ver tabla de librerías)
- [x] Playwright: navegación y tema en Desktop Edge + Pixel 7

### F3 — Pantallas núcleo (con datos reales de Neon) ✅

**Decisión de escritura (paso 0, aprobada 2026-11-28):** la UI escribe en Neon con una **server action**
(`app/actions.ts`) que llama a `lib/bet-db.recordBet` y `lib/bankroll-db.debitBankrollTotal` en el
servidor. `/api/bets/record` no se usa desde el navegador: exige `CRON_SECRET` y ese secreto nunca baja
al cliente. Backend (`app/api/**`, `lib/**`, `prisma/**`) sin cambios.
- **Frontera:** zod valida el pick y el stake (entero > 0) antes de tocar la BD.
- **Acceso:** una server action es un POST público, y la app también es pública. La escritura exige un
  **código de escritura** (`APP_WRITE_PASSCODE`, solo en el servidor). Se pide una vez y el servidor lo compara
  en tiempo constante. Si coincide, deja una cookie httpOnly firmada con HMAC (`SameSite=Strict`, `Secure`
  en producción, 90 días). Como `lib/auth`: abierto en desarrollo si falta la variable, cerrado en producción.
- **Bankroll, igual que el v1:** primero descuenta el stake (`debit`, rechaza si no alcanza), después registra
  el ticket. Si falla o el ticket ya existía, devuelve el stake (`refund`). Neon HTTP no tiene transacciones:
  es compensación manual, como en el v1. Los crons liquidan tickets pero no tocan el bankroll.

- [x] **Inicio / Picks seguros** (`/api/predict`): pick del día (Border Beam), lista, filtros de liga/país
- ~~**Constructor de combinadas** (`/api/parlay`)~~ — **fuera de alcance (2026-11-26):** la v2 es solo
  picks seguros (simples). `/api/parlay` queda en el backend congelado sin uso en la UI.
- [x] **Registrar apuesta** (`/api/bets/record`) con Slide to Confirm
- [x] **Historial / bankroll** (`/api/bankroll`, `/api/results`): estados, liquidación
- [x] Estados vacíos, carga (skeleton animado) y error en cada pantalla
- [x] Playwright e2e de cada flujo en ambos dispositivos

### F4 — Analítica ✅
- [x] **Stats** (`/api/stats`, `/api/stats/summary`): ROI, yield, hit rate con gráficos Bklit
- [x] **Salud del modelo** (`/api/analytics/health`): CLV, calibración, drawdown, anillos de readiness
- [x] **Equipos** (`/api/teams/profiles`): perfiles, forma, splits local/visita
- [x] Rendimiento por **tipo de mercado** (base para F5)
- [x] Pendientes de F3: cerrados o descartados con su porqué (ver Bitácora)
- [x] Estados (vacío, carga, error, muestra insuficiente), gráficos accesibles y Playwright en ambos dispositivos

### F5 — Datos frescos y calidad del modelo ✅

**Rama apilada** `f5-model-quality` sobre `f4-analytics` (PR de F1 a F4 abiertas). **Primera fase que escribe
datos de modelo en Neon:** cada escritura requiere un sí de Jaime en el chat, con respaldo JSON fuera del repo.
Los workflows nuevos quedan con `workflow_dispatch`; el `schedule` va comentado hasta F7.
**Corrección del plan (paso 0):** los crons del v1 **no** están escribiendo a diario. Ver el diagnóstico en la Bitácora.

- [x] Diagnóstico de solo lectura (crons del v1, freshness, causa de los perfiles) en la Bitácora
- [x] Workflow `timesfm-forecast.yml` (manual hasta F7; último dato en Neon: 2026-10-01)
- [x] Workflow `ingest-referees.yml` (manual hasta F7; último dato en Neon: 2026-09-03)
- [x] Análisis de acierto/calibración por mercado con el historial liquidado
- [x] Validar o castigar mercados secundarios (córners/tarjetas, hoy heurísticos)
- [x] Corregir el optimismo en código, medido out-of-sample; documentar resultados aquí
- [x] Perfiles de equipo: arreglo en `team-profiler` y reconstrucción (con aprobación)

### F6 — Calidad y limpieza ✅
**Rama apilada** `f6-quality` sobre `f5-model-quality` (PR de F1 a F5 abiertas).
- [x] Suite Playwright completa (smoke + flujos) en CI
- [x] Accesibilidad: teclado, foco visible, lector de pantalla (árbol accesible; NVDA y TalkBack quedan para Jaime), contraste (tabla de arriba)
- [x] Rendimiento: Lighthouse móvil ≥ 90 en Performance y Accesibilidad
- [x] `/impeccable audit` y `/ponytail-audit` sobre todo el repo
- [x] Podar `lib/` de módulos solo-cliente del v1 que la v2 no usa

### F7 — Despliegue y corte ✅
**Reglas del corte:** cada acción en Vercel, GitHub, Neon o el repo v1 lleva un sí de Jaime en el chat. Nunca dos
liquidadores activos a la vez. Los secretos los carga Jaime en los paneles. **Vercel Hobby** (confirmado 2026-11-29):
crons a lo más diarios y con hasta 59 min de desfase, `maxDuration` ≤ 300 s, una región (`gru1`, junto a Neon `sa-east-1`).
- [x] 0. F1–F6 fusionadas a `main` (PR #6, merge commit; #1–#5 quedan fusionadas), CI verde, rama `f7-cutover`
- [x] 1. Código previo al deploy: `vercel.json` sin crons (`cron/calibrate` fuera para siempre), bearer en predict,
  parlay, matches y results, rutas `cron/warm-predict` y `cron/closing-odds` listas sin activar, migración
  `singleKey` aplicada (aprobada)
- [x] 2. Proyecto Vercel nuevo para la v2, variables de entorno, región `gru1`, primer deploy sin crons
- [x] 3. Verificación en producción sin crons
- [x] 4. Apagar crons y workflows del v1 (**antes** de activar los de la v2) y decidir su deploy
- [x] 5. Activar crons de la v2 y workflows de GitHub (cuota diaria cubierta)
- [x] 6. Verificación con crons activos (24–48 h): liquidación sin duplicar, bankroll quieto, filas nuevas
- [x] 7. Repo v1 legacy y archivado, sección Repo actualizada, plan de rollback en la Bitácora

### F8 — Libro de bankroll (base de todo) ✅
**Regla:** el bankroll es el saldo real de Jaime y cambia solo con apuestas liquidadas y movimientos que él registra.
Reemplaza la regla de F3 ("los crons no tocan el bankroll"). Escrituras en bankroll o liquidación: sí de Jaime en el
chat, test antes del deploy, sin backfill automático. Sin esto, ROI y drawdown no sirven para decidir nada.
- [x] 1. Diagnóstico solo lectura: por qué `cron/settle` y `bets/sync-outcomes` no acreditan ganancias; cuántas apuestas ganadas quedaron sin acreditar y cuánto suman
- [x] 2. Acreditar el pago al liquidar (stake × cuota), una vez por ticket, con test de doble liquidación
- [x] 3. Ganancias ya liquidadas: un solo ajuste explícito aprobado por Jaime
- [x] 4. Movimientos manuales (depósito, retiro, corrección) con motivo, tabla propia, `PUT /api/bankroll` con el passcode de F3
- [x] 5. Verificación: el saldo de la app cuadra con la casa de apuestas; anotar en la Bitácora el ROI y drawdown recalculados

### F9 — Prueba de ventaja y control de riesgo (go / no-go) ✅ (veredicto: no decidido)
**Objetivo de esta fase:** saber si hay ventaja real antes de arriesgar más. Mientras no pase el criterio, el stake
real se mantiene al mínimo que Jaime fije.
- [x] 1. Medición del CLV confiable: capturar la cuota cerca del kickoff (hoy ~6 h antes; solo 134 de 416 caen en la ventana) y decidir si los empates cuentan como fallo (**regla:** no cuentan; F7 los saca de `compared`, verify en `verify-pro-metrics`)
- [x] 2. Línea base congelada (versión, Brier, calibración, CLV, fecha) para comparar cada cambio
- [x] 3. Criterio de go fijado antes de medir: CLV medio positivo con n ≥ 100 liquidadas, Brier mejor que la línea base fuera de muestra, calibración dentro de ±3 pp por mercado con n suficiente
- [x] 4. Criterio de parada (kill switch): si tras 100 liquidadas el CLV es ≤ 0 o el Brier empeora, el stake real se detiene y se revisa el modelo (a mano, revisión semanal)
- [x] 5. ~~Control de riesgo con Jaime: fracción de Kelly (hoy 25 %), tope por apuesta, tope de pérdida mensual en % del bankroll~~ descartado por Jaime (2026-12-04)
- [x] 6. Readiness de F4 en verde antes de subir stakes (revisado: no pasa, los stakes no suben)

### F10 — Mejoras del modelo, una por una
**Regla:** cada cambio tiene hipótesis, criterio escrito antes y backtest sobre picks liquidados con fecha de corte.
Solo entra si pasa el criterio de F9 fuera de muestra. Un cambio a la vez, en la Bitácora.
- [x] 1. Cola de candidatos ordenada por impacto esperado: cuota de mercado como señal (aplicada, 2026-12-22), alineaciones y lesiones, forma reciente ponderada por rival (medida: no mejora al mercado)
- [ ] 2. Por cada candidato: backtest, decisión (aplicar o descartar) y registro en la Bitácora
- [ ] 3. Revisar cada mes si el ROI real sigue la línea de CLV; si no, el problema está en la ejecución (cuota tomada, stake), no en el modelo

### F11 — Recomendador de stake (solo con ventaja probada)
**Regla:** recomienda cuánto apostar a partir del bankroll real y de los topes que fije Jaime (F9, paso 5). Hasta que F9
dé **go**, recomienda el stake mínimo y no el de Kelly: un stake no crea ventaja, y si el modelo está sobrestimado
(+20 a +26 pp en F5 y F8), Kelly apuesta de más. Reutiliza `lib/stake-engine` (Kelly 25 %, tope por apuesta); no añade
un motor nuevo.
- [ ] 1. Decidir con Jaime: fracción de Kelly, tope por apuesta, tope de pérdida mensual y qué pasa al activarse el kill switch de F9
- [ ] 2. Stake recomendado en la hoja de registro, con el tope que lo limita y el motivo; sin go de F9, el stake mínimo
- [ ] 3. Tope de pérdida mensual calculado desde `BankrollMovement` y las liquidaciones; al llegar al tope, la recomendación es 0 y lo dice
- [ ] 4. Comparar el ROI real con lo recomendado tras 100 liquidadas; anotarlo en la Bitácora

### F12 — Apps nativas (Tauri 2) — al final, no mejora las ganancias
- [ ] Instalar Rust, Tauri CLI, Android SDK + NDK
- [ ] Shell Tauri que carga la app desplegada (el backend vive en Vercel)
- [ ] Build Windows (`.msi`) y Android (`.apk`), iconos y splash con la paleta
- [ ] Publicar binarios en GitHub Releases

---

## Bitácora
_Una entrada por fase cerrada: fecha, qué se hizo, decisiones, pendientes._

### 2026-11-26 — F0 cerrada
- Backend portado desde el v1 ya limpio (sin Groq, sin The Odds API, sin árboles XGBoost vacíos).
  El modelo de mercados secundarios es heurístico: `lib/secondary-markets.ts`.
- Eliminados los módulos solo-cliente del v1 (`api-rate-limit-cooldown`, `bankroll-store`,
  `bet-record-client`, `builder-restore`, `dashboard-storage`): el frontend nuevo define su propio estado.
- Skills de proyecto en `.claude/skills/`: impeccable (+ hooks en `.claude/settings.json`), graphify
  (grafo local en `graphify-out/`, no versionado), playwright-cli (Edge como navegador por defecto).
- Ponytail va como plugin de usuario (`ponytail@ponytail` v5.3.3, marketplace
  `DietrichGebert/ponytail`, con hooks/statusline); se borró la copia local de sus 6 skills.
  Quien clone el repo debe instalar el plugin para tener `/ponytail-audit`.
- CI: `tsc` + lint + `npm run verify` (38/38) + build + Playwright (Desktop Edge y Pixel 7).
- `ingest-advanced-stats.yml` queda **solo manual** en la v2 hasta el corte (F7): el v1 lo sigue
  corriendo a diario contra la misma Neon.
- Tipografía Geist es provisional (se decide en F1).

### 2026-11-26 — F1 cerrada
- `PRODUCT.md` (`/impeccable init`) y `DESIGN.md` + `.impeccable/design.json` (`/impeccable document`).
  **Alcance de producto:** la v2 es solo picks seguros; el constructor de combinadas sale de F3.
- **Tipografía "Marcador":** Big Shoulders (display, eje `opsz`, mayúsculas) + Schibsted Grotesk (UI) +
  Geist Mono con `tabular-nums` para cuotas y montos. `display-lg` fluido con `clamp()`.
- **Tokens** en `app/globals.css` (Tailwind 4): superficies alineadas a la semántica shadcn
  (`primary` = CTA `#D63A24`, `accent` = hover silencioso), radio base 0.875rem, `shadow-raised` /
  `shadow-overlay`, estados `won/lost/pending/void` + `value/risk` (perdida = arcilla apagada).
  Bloque oscuro en `:root, .dark` para poder forzar tema por sección. Contraste verificado por
  `scripts/verify-contrast.ts`, ahora parte de `npm run verify` (38/38). `run-backtest-compare` sale de la lista offline: lee Neon y football-data y rompía el CI desde F0.
- **Movimiento:** `components/motion/tokens.ts` (150/240/420 ms, ease-out expo, springs
  snappy/gentle/bouncy) y `<MotionConfig reducedMotion="user">` en `app/providers.tsx`.
- **Componentes:** shadcn (radix) + registries `@magicui`, `@smoothui`, `@kokonutui`, `@bklit`,
  `@lucide-animated`. Se re-tokenizaron los colores fijos (zinc/emerald/red) de Kokonut y Magic UI;
  textos de accesibilidad en español; formateadores de Bklit en `es-CL`. Nuevos propios:
  `StatusBadge`, `ProbabilityBar`.
- **Descartados:** SmoothUI Number Flow (stepper 0–999) → `@number-flow/react`; SmoothUI Dynamic
  Island (demo) → Kokonut Status Island; Kokonut Liquid Gauge → `ProbabilityBar`; Magic Card
  (recargaba el hero); unlumen UI (registry *degraded*, duplica lo elegido). lucide-animated entra
  solo para íconos con estado o navegación.
- **`/lab`** (404 en producción, datos de ejemplo, sin Neon) + smoke Playwright en Desktop Edge y
  Pixel 7. `/impeccable critique`: 23/36 → se corrigieron los 2 P1 y los 3 P2 (anillos = muestra
  liquidada, hidratación del toggler, gráficos con eje Y y referencia implícita, tabla y stake en
  móvil, Dock 44 px). `impeccable detect`: solo queda `marquee` (aceptado: asignado por el plan,
  con pausa por teclado y stop con movimiento reducido).
- **Trampas encontradas:** `shadcn init` sobrescribió `lib/utils.ts` (backend congelado) y añadió
  el paquete `cn`: se restauró y se quitó. Cada `shadcn add` puede re-inyectar bloques `:root`/`.dark`
  al final de `globals.css` que pisan los tokens: revisar el diff tras cada instalación.
  ESLint: `react-hooks/refs` e `immutability` apagadas solo para `components/charts/**` y
  `components/kokonutui/**` (código vendorizado).
- **Pendientes:** unificar formato CLP (`lib/utils.formatCLP` "$5.000 CLP" vs `Intl` "$5.000")
  antes de F3; demo de estado de error en Status Island; barra inferior Android y Dock reales en F2.


### 2026-11-28 — F2 cerrada
- **Rama apilada:** `f2-app-shell` sale de `f1-design-system`, porque la PR de F1 seguía abierta y `main`
  no tenía el sistema de diseño. La PR de F2 va a `main` e incluye F1 hasta que esa se fusione.
- **Shell** en `app/layout.tsx`: header fijo arriba, `components/shell/app-nav.tsx` con el **Dock** de
  Magic UI desde `md` (≥ 768 px) y una **barra inferior** fija bajo `md` (5 pestañas de 56 px,
  `safe-area-inset-bottom`, la activa lleva una píldora deslizante y la etiqueta en negrita, más
  `aria-current`). En el Dock, la activa lleva círculo relleno y un punto. Íconos lucide-animated (se agregó
  `users` para Equipos). Enlace "Saltar al contenido". `devIndicators: false`: el indicador de Next tapaba "Inicio".
- **Transiciones:** `<ViewTransition default="page">` de React en `app/template.tsx` (el template se
  remonta en cada navegación; el layout no). La página saliente se va en 150 ms y la nueva entra en 240 ms
  con 6 px de desplazamiento. `::view-transition { pointer-events: none }` evita bloquear clics. Con
  movimiento reducido no hay animación. `AnimatePresence` se descartó (ver tabla).
- **Tema:** next-themes + Animated Theme Toggler en el header (el de `/lab` se quitó). Oscuro por
  defecto y persistente. El script de next-themes pone la clase antes de pintar; Playwright lo verifica en
  `domcontentloaded` tras recargar, en ambos temas.
- **Header (solo lectura):** `GET /api/bankroll` y `GET /api/quota`, validados con zod. El bankroll se
  muestra con Number Flow y además como texto sr-only, porque Number Flow lee los dígitos sueltos. Si falla,
  muestra "Reintentar". La cuota de API-Football va en la Status Island con 5 estados: consultando, normal,
  baja (≤ 20 %), sin sincronizar (`fromHeaders: false`, sin reintento) y error con "Reintentar".
  **En la UI nunca se dice "cuota" para esto:** en apuestas, cuota es la cuota de la apuesta.
  Se usa "API 62/100".
- **Formato CLP:** un único formateador de UI, `components/format.ts` (`Intl` es-CL, sin decimales,
  "$5.000"); `CLP` también alimenta `<NumberFlow format>`. `lib/utils.formatCLP` ("$5.000 CLP") queda
  solo para el backend congelado. `/lab` ya lo usa.
- **PWA:** `app/manifest.ts` (`theme_color` #1B4532, fondo #0B1C14, `display: standalone`), iconos
  192/512 y maskable 512 en `public/icons/` (generados con la paleta y Big Shoulders). El prompt de
  instalación usa `beforeinstallprompt`; "Ahora no" o el rechazo del navegador lo silencian para siempre
  (`localStorage`). **Sin service worker y sin offline** (ver tabla).
- **Breakpoints:** `sm` (640 px) muestra la marca completa y la isla sin tope de ancho; `md` (768 px)
  cambia de barra inferior a Dock.
- **Placeholders** de Inicio, Historial, Stats, Salud y Equipos con `EmptyScreen` (Background Paths con
  `speed={0}`: dibuja y se queda quieto, sin loop sin pausa).
- **Status Island (vendorizada):** textos accesibles en español; en móvil la píldora cerrada oculta el
  chip inerte de acción (el "Reintentar" real está en la lista abierta). Esto cierra el pendiente de F1 sobre
  el estado de error.
- **Playwright** (20/20, Desktop Edge + Pixel 7): navegación por Dock y barra, `aria-current`, zonas
  ≥ 44 px, tema y persistencia, header con cuota normal/baja/sin sincronizar y con ambas APIs caídas,
  manifest e iconos, y prompt de instalación. `e2e/fixtures.ts` simula `/api/bankroll` y `/api/quota` en
  **todos** los tests: ninguno toca Neon.
- **Calidad:** `impeccable detect` sin hallazgos en los archivos de F2 (los 11 avisos son de componentes
  vendorizados de F1; `flat-type-hierarchy` sobre el HTML del build es falso positivo porque no carga el CSS).
  `/impeccable critique` 23/40: se corrigieron el número cortado en móvil, el término "cuota", los errores
  inconsistentes, la jerga "Fase N" en los vacíos, la animación infinita y los textos en inglés.
  `/ponytail-audit`: se añadió `try/finally` al prompt de instalación y un test del estado sin sincronizar.
- **Pendientes para F3:**
  - `GET /api/quota` puede escribir en Neon: si hoy no está sincronizada, el backend llama a `/status` de
    API-Football y guarda el snapshot. Lo mismo hace el v1. Decidir si el header debe evitarlo.
  - `GET /api/bankroll` inserta valores por defecto si falta la fila (hoy existe).
  - Refrescar el bankroll del header tras registrar una apuesta.
  - Dock solo con íconos en escritorio (etiqueta al hover/foco): evaluar etiquetas visibles.
  - `themeColor` fijo #1B4532 en ambos temas.
  - Si `beforeinstallprompt` dispara antes de hidratar, esa visita no muestra el prompt.

### 2026-11-28 — F3 cerrada
- **Rama apilada:** `f3-core-screens` sale de `f2-app-shell`, porque las PR de F1 y F2 siguen abiertas. La PR va a
  `main` e incluye F1 y F2 hasta que esas se fusionen.
- **Escritura y acceso:** ver la decisión del paso 0 arriba. Es la server action `app/actions.ts` (`recordSafeBet`,
  `unlockWrites`), con zod en la frontera, código de escritura y cookie HMAC (`app/_server/access.ts`), y los descuentos
  y devoluciones del bankroll al estilo del v1. La devolución de un duplicado queda fuera del `try` para no devolver dos
  veces. `scripts/verify-write-access.ts` (ya en `npm run verify`, 39/39) comprueba que producción sin código rechaza.
  Nueva variable `APP_WRITE_PASSCODE` en `.env.example`. **Backend sin cambios.**
- **Origen de los datos** (todo pasa por `app/_server/source.ts`):
  - **Inicio:** el handler `GET /api/predict` llamado en el servidor, en el mismo proceso (`safeOnly=true`, `date`,
    `countries`/`leagueIds`, estrategia por defecto `daily-safe`). Así usa la misma caché de Neon que la ruta y no
    hace un fetch a sí mismo. Las apuestas ya registradas del día salen de `lib/bet-db.listSafeHistoryForDate` y la
    tarjeta muestra "Registrada".
  - **Hoja Registrar apuesta:** el bankroll del header (`/api/bankroll`, ahora un store compartido en
    `components/shell/bankroll-store.ts`) y el stake sugerido de `lib/stake-engine.calculateSingleStake` (Kelly 25 %,
    tope 2 %).
  - **Historial:** `lib/bet-db.listTicketsAsHistory` en un server component, con `connection()` para que `next build`
    no lo prerenderice leyendo Neon. La liquidación solo se muestra: la UI no la dispara.
  - **Escrituras que ya hacía el v1:** leer picks puede escribir la caché de predict en Neon (`ApiCache`), igual que la
    ruta HTTP.
- **Pantallas:**
  - **Inicio:** pick del día con Border Beam y `ProbabilityBar`. El resto de la lista con una variante compacta de
    `ProbabilityBar`, cuota en Geist Mono, y badge de value o riesgo. Debajo, la cinta "Partidos del día" (Marquee con
    pausa y lista sr-only).
  - **Filtros en la URL** (`?fecha=&pais=&liga=`), validados contra las opciones: una URL editada vuelve a "hoy, todo".
    La fecha usa Wheel Picker en móvil y botones segmentados desde `md`.
  - **Hoja de registro** (shadcn `dialog`, hoja inferior en móvil): stake con Wheel Picker en móvil e input numérico en
    escritorio, pago potencial en CLP, y Slide to Confirm. Para teclado, Enter sobre el thumb confirma. Además hay
    "Registrar sin deslizar" (WCAG 2.5.7). El monto enviado se congela, una guarda por ref bloquea el doble envío y el
    header se actualiza con el saldo que devuelve el servidor.
  - **Historial** agrupado por día con Ganada/Perdida/Pendiente/Nula, resumen (ganancia neta, apostado, acierto,
    pendientes) y la curva de ganancia acumulada (Bklit Line Chart) con trazo neutro y la línea de cero punteada.
  - **Cada pantalla tiene sus estados:** vacío (`EmptyState`), carga (Skeleton con la forma del contenido) y error con
    "Reintentar" (`ErrorState`, `router.refresh`), más `app/error.tsx`. "Cuota" solo designa la cuota de una apuesta; el
    presupuesto de API-Football sigue siendo "API 62/100".
- **Pendientes de F2:**
  - **Escritura de `/api/quota`: se mantiene.** Escribe como mucho una vez al día, cuando hoy no está sincronizado. Es
    idempotente, es metadata de la API y no datos de apuestas, y evitarla exigiría tocar el backend.
  - **Etiquetas visibles del Dock: descartado.** Son 5 íconos con `aria-label`, tooltip al hover y al foco, y estado
    activo. Las etiquetas romperían la magnificación del Dock. El critique lo marcó como detalle menor; se revisa en F6.
  - **`themeColor` por tema: descartado.** El plan fija `#1B4532` como `theme_color` de marca en ambos temas, igual que
    el manifest.
  - **`beforeinstallprompt` antes de hidratar: resuelto.** Un script inline en el layout guarda el evento en
    `window.__cwpInstall` y `InstallPrompt` lo lee al montar, con su test.
  - **Refrescar el bankroll tras registrar: resuelto.**
- **Playwright** (57 pasan y 1 se omite a propósito: el stake 0 no aplica en móvil, porque la rueda solo ofrece montos
  positivos):
  - `next dev` corre con `E2E_FIXTURES=1`, un `DATABASE_URL` que no lleva a ningún lado, una clave de API falsa y un
    código de prueba. `reuseExistingServer: false`.
  - En el servidor, picks, historial y la acción salen de `e2e/data.ts`, con un escenario por cookie: ok, empty,
    error, duplicate, record-error, insufficient y registered.
  - En el navegador, `e2e/fixtures.ts` aborta cualquier `/api/**` que no esté simulado.
  - **Cubre:** filtros y Atrás; vacío; error con recuperación; registro con arrastre y con teclado; doble envío (1 sola
    acción); duplicado; fallo con devolución; bankroll insuficiente; pick sin value; y la hoja sin bankroll. Timeouts de
    60 s por test y 10 s en `expect`, porque `next dev` bajo carga paralela tardaba.
  - `.claude/launch.json` suma `next-fixtures` (puerto 3200) para revisar la UI sin Neon.
- **Calidad:**
  - **`impeccable detect`:** 0 hallazgos en los archivos de F3. En las páginas, solo la `marquee` ya aceptada; el
    `low-contrast` de la capa en el navegador fue un falso positivo por un cambio de tema concurrente.
  - **`/impeccable critique`: 23/40.** Se corrigieron los P1 y P2:
    - sin bankroll, la hoja avisa "no se puede calcular el 2 %" y la rueda llega hasta $5.000;
    - los picks sin value tienen botón terciario y el aviso "Kelly sugiere no apostar";
    - el gráfico tiene altura fija en móvil, trazo neutro y línea de cero;
    - la isla usa el ícono de aviso cuando no está sincronizada;
    - el bankroll caído dice "No disponible · Reintentar".
  - **`/ponytail-audit`:** se arregló la doble devolución, se agregó el verify de acceso y se unificó el formato de hora.
- **Pendientes para F4:**
  - **Hoja de registro sin el contexto del pick** (P3): modelo, implícita y value; y el título en Big Shoulders sin
    mayúsculas.
  - **No se explica por qué un pick es el del día:** es el más probable, no el de más value. Falta ayuda inline para
    Value y Kelly.
  - **Ajustes menores:**
    - el Dock tapa la primera tarjeta de "Más picks";
    - "Pausar cinta" parece texto;
    - en tema claro, la banda del Wheel Picker se ve poco;
    - el vacío de Inicio no ofrece "Ver mañana";
    - ArrowDown baja el stake en la rueda.
  - **Tope del 2 %:** usa el `maxRiskSingle` por defecto (`shortcut:` en `components/picks/register.tsx`). Leer el
    valor real cuando F4 muestre los ajustes del bankroll.
- **Verificación con Neon real (solo lectura, aprobada, sin registrar apuestas):** Inicio cargó con datos reales.
  - **Picks:** pick del día FSV Mainz 05 vs Union Berlin, Más de 2,5 a 1,50, modelo 92 %, más 1 pick extra. Las
    cuotas son de casa de apuestas (sin el flag `POISSON_FAIR_ODDS`).
  - **Header:** bankroll real y el estado de la API.
  - **Lo que se vio:**
    - **Tiempo de carga:** el primer cálculo del día tardó unos 4 minutos. El plan de API-Football permite 10
      consultas por minuto, devuelve 429 y el backend cae a rosters y cuotas de respaldo. Mientras tanto la UI muestra
      el esqueleto sin decir que está calculando.
    - **View Transition:** el de F2 se aborta por timeout (`TimeoutError` en consola, inofensivo) cuando la sección se
      resuelve tan tarde.
- **Pendientes nuevos para F4, de esa prueba:**
  - Aviso de "calculando el día" cuando la carga pasa de unos segundos.
  - Silenciar o evitar el timeout del View Transition en cargas largas.
  - Mostrar el flag `POISSON_FAIR_ODDS` cuando un pick no tenga cuota real, porque en ese caso el value no significa
    nada.
  - Evaluar precalentar la caché de predict con un cron antes de que Jaime abra la app.

### 2026-11-28 — F4 cerrada
- **Rama apilada:** `f4-analytics` sale de `f3-core-screens`, porque las PR de F1, F2 y F3 siguen abiertas. La PR va a
  `main` e incluye F1 a F3 hasta que esas se fusionen.
- **Solo lectura. Backend sin cambios** (`app/api/**`, `lib/**`, `prisma/**` intactos). Ningún botón, acción ni server
  action llega a `PATCH /api/stats` (borra apuestas), a `POST` ni a `PATCH /api/teams/profiles` (reconstruye o edita perfiles).
- **Origen de los datos** (todo pasa por `app/_server/source.ts`, con `connection()` en cada pantalla y escenarios en `e2e/data.ts`):
  - **Stats:** `lib/bet-db.listTicketsAsHistory` (los mismos tickets de `GET /api/stats`, sin el `trainingExport` pesado
    del summary) más el bankroll de `lib/bankroll-db.getOrCreateBankroll` (lo mismo que `GET /api/bankroll`). Las
    métricas salen de `components/analytics/metrics.ts`, con las reglas de `lib/stats`: las pendientes y las nulas no
    cuentan. Lo prueba `scripts/verify-analytics.ts` (en `npm run verify`, 40/40).
    - **Yield** = ganancia ÷ apostado. **ROI sobre bankroll** = ganancia ÷ bankroll actual. **Acierto** = ganadas ÷ liquidadas.
    - **Por mercado:** por selección, no por ticket. El stake de una combinada del v1 se reparte entre sus selecciones,
      como hace `buildStatsSummary` por liga.
    - **Periodo** en la URL (`?periodo=7|30|90`, "Todo" por defecto).
  - **Salud:** `lib/algorithm-health.buildAlgorithmHealthReport` más `lib/readiness.buildReadinessReport(bankroll real)`,
    igual que `GET /api/analytics/health?bankroll=`. Las frases de cada métrica son propias: las del backend tenían tono
    de venta.
  - **Equipos:** `lib/team-profiler.searchTeamProfiles(q, 300)`, igual que `GET /api/teams/profiles`. La **forma reciente**
    son los últimos 5 `MatchFixture` terminados del equipo (lectura Prisma en `source.ts`), la misma tabla con la que se
    arman los perfiles. `shortcut:` la lib devuelve `[]` si Neon falla, así que una caída se ve como "ningún equipo";
    mostrar el error exige tocar el backend.
- **Pantallas:**
  - **Stats:** ganancia neta, yield, ROI y acierto con Number Flow, cada uno con su n al lado. La curva de ganancia
    acumulada (Line Chart, reutiliza `PnlChart`). El Bar Chart y la tabla por mercado muestran acierto contra implícita,
    ventaja en pp, yield, muestra y la marca **Heurístico** en córners, tarjetas y goles de un equipo +1,5.
  - **Salud:** el veredicto va primero ("1 de 6 criterios pasan. Mantén el stake conservador."). Después vienen los
    anillos de la Apple Activity Card y el valor de cada uno al lado:
    - CLV: cierres comparados frente a 30;
    - Yield: liquidadas frente a 300;
    - Calibración: selecciones frente a 300.
    Siguen la calibración por mercado (gráfico solo con los que tienen 8 o más selecciones, tabla con todos) y la lista
    de los 6 criterios. **Un solo vocabulario:** bajo la muestra que pide cada métrica dice "Sin muestra suficiente",
    nunca "No pasa".
  - **Equipos:** búsqueda con debounce en `?q=` (también funciona con Enter antes de hidratar) y equipo en `?equipo=`.
    En móvil va la lista y después el detalle, con "Todos los equipos"; desde `md`, lado a lado. El detalle trae la
    forma (G/E/P con letra, palabra y tinte), los splits local/visita, más de 2,5, y córners y tarjetas si existen.
  - **Estados en las tres:** vacío (`EmptyState`), carga (`AnalyticsSkeleton` con la forma del contenido), error con
    Reintentar y **muestra insuficiente** como estado propio (`SampleState`: "3 de 30 liquidadas", con barra de
    progreso). Bajo 30 liquidadas las cifras de Stats van atenuadas.
  - **Gráficos accesibles:** gráfico con `aria-hidden` y la misma información en tabla con `<caption>` o en un resumen
    sr-only. Ejes en es-CL. Barras neutras en dos luminancias con el valor escrito encima. En móvil, el gráfico de barras
    se desplaza en horizontal en vez de pisar las etiquetas.
- **Muestra por mercado con datos reales (entrada para F5).** Neon, 2026-11-28: 541 tickets liquidados, yield −12,1 %,
  ROI sobre bankroll −47,9 %, acierto 66,5 %.
  - **Suficiente (≥ 30 selecciones):**
    - Goles más/menos: 402, ventaja +0,1 pp, yield +4 %;
    - Doble oportunidad: 158, −9 pp, −34 %;
    - Goles del 1.er tiempo: 58 + 23 + 1 (los `ht_*` quedaron sueltos en esa lectura; ya se agrupan).
  - **Cerca:** Ambos marcan 29, 1X2 25, Goles de un equipo +1,5 (heurístico) 25.
  - **Insuficiente:** Marca un equipo 6, Córners 4 (heurístico, 25 % de acierto contra 57 % implícito), Empate no apuesta 1.
    Tarjetas no tiene selecciones liquidadas.
  - **Calibración:** el modelo es **optimista en todos los mercados con muestra**: predice 91,5 % de media y acierta 71 %
    (+20,5 pp). Más de 1,5: +17 pp con n 236. Local o empate: +23 pp con n 135.
  - **CLV:** 7,1 % (6 de 85). **Drawdown:** 57,7 % del bankroll actual. Pasa 1 de 6 criterios (la muestra).
  - **Perfiles de equipo desactualizados:** ninguno pasa de 2 partidos analizados, aunque `MatchFixture` ya tiene 5 o más
    partidos terminados por equipo (Atlético-MG: 2 en el perfil, 5 en la forma). Hoy todos los equipos muestran
    "Muestra insuficiente".
- **Pendientes de F3:**
  - **Hoja de registro: resuelto.** Trae el contexto del pick (`ProbabilityBar` compacta con modelo e implícita, y el
    badge de value) y el título en Big Shoulders mayúsculas.
  - **Por qué es el pick del día, y ayuda de Value y Kelly: resuelto.** Un `<details>` en el héroe: "es el de más
    probabilidad, no el de más value", más qué es Value y qué es Kelly. Kelly también se explica en la hoja.
  - **"Calculando el día…": resuelto.** `SlowNotice` dentro del esqueleto de Inicio, a los 4 s, en una región `status`.
  - **TimeoutError del View Transition: mitigado, sin verificar.** `app/template.tsx` anima solo la entrada y la salida
    (`default="none" enter="page" exit="page"`): resolver un Suspense dentro de la página ya no es un "update" animado.
    No se pudo reproducir el error en Playwright con ninguno de los dos templates, así que **no hay test**. Hay que
    confirmarlo en la próxima carga larga real.
  - **`POISSON_FAIR_ODDS`: resuelto.** El badge dice "Cuota estimada", el botón no lleva peso de CTA, y la hoja dice "Sin
    cuota real: Kelly no aplica" y no sugiere stake.
  - **Tope de riesgo: resuelto.** El store del header lee `maxRiskSingle` de `GET /api/bankroll` (zod; fuera de rango o
    ausente, cae al 2 % por defecto) y se quitó el `shortcut:` de `register.tsx`. No se editan ajustes.
  - **Ajustes menores:**
    - **Dock que tapa "Más picks": resuelto en parte.** `scroll-padding-bottom` en `<html>` para que un control
      enfocado no quede bajo el Dock ni bajo la barra (WCAG 2.4.11). Que un dock flotante tape contenido en reposo es
      propio del patrón.
    - **"Pausar cinta": resuelto.** Botón outline con ícono Pausa/Reproducir y `aria-pressed`.
    - **Banda del Wheel Picker en tema claro: resuelto.** Lleva un `ring` inset de borde.
    - **"Ver mañana" en el vacío de Inicio: resuelto.** Ofrece el día siguiente.
    - **ArrowDown en la rueda: descartado.** La rueda es `role="spinbutton"`, y según ARIA APG la flecha abajo baja el
      valor. Invertirla rompería lo que espera un lector de pantalla.
  - **Precalentar la caché de predict: evaluado, no activado** (los crons se tocan en F7).
    - **Propuesta:** un cron diario a las 21:00 de Chile que llame `GET /api/predict?safeOnly=true&date=<mañana>`. Una
      fecha futura se cachea 720 min (`CACHE_TTL_MINUTES.FUTURE`), así que dura hasta las 09:00 del día siguiente. El
      día actual se cachea solo 30 min, por eso no sirve calentarlo de madrugada.
    - **Límites:** solo calienta la vista sin filtros (la clave incluye país y liga). El primer cálculo tarda unos
      4 min, más que el `maxDuration` de 60 s de los crons actuales, así que necesita `maxDuration` de 300 o más.
      Consume consultas de API-Football del mismo día.
- **Playwright** (85 pasan y 1 se omite a propósito, el de F3; 83 al abrir la PR, 2 más por la revisión):
  - **Por pantalla:** datos, vacío, error con recuperación y muestra insuficiente (`thin`).
  - **URL y Atrás:** periodo en la URL con Atrás; búsqueda con debounce en `?q=` y equipo en la URL con Atrás; lista y
    detalle en móvil frente a lado a lado.
  - **Pendientes de F3:** cada uno tiene su test. Hay escenario `slow` (picks a los 20 s) y un pick con
    `POISSON_FAIR_ODDS` en los fixtures.
- **Calidad:**
  - **`impeccable detect`:** 0 hallazgos en las fuentes y en `/stats`, `/salud` y `/equipos` a 390×844 y a 1440×900.
    Los `nested-cards` y `straggler` de un equipo con muestra corta quedaron resueltos (SampleState en franja, texto con
    `text-pretty`). En Inicio quedan la `marquee` ya aceptada y un `cramped-padding` en la tarjeta del pick del día,
    probablemente un falso positivo del `<details>` cerrado.
  - **`/impeccable critique`** (dos evaluaciones aisladas): **29/40**. Se corrigieron:
    - **P1:** tablas y eje cortados en móvil;
    - **P1:** veredictos contradictorios entre 30 y 300;
    - **P2:** falta la columna de ventaja;
    - **P2:** el veredicto de Salud quedaba enterrado;
    - **P3:** cifras sin atenuar con muestra corta;
    - y detalles: "PJ" visible, copy del drawdown, `pending@tint` agregado a `verify-contrast`.
  - **Quedan para F6:** orden de tablas por columna, filtro de periodo en Salud, enlace equipo → picks, y los ticks
    "$5 K" frente a "$20 k" del eje compacto.
  - **`/ponytail-audit`:** se arreglaron el stake de Kelly sugerido para picks sin cuota real, el equipo no encontrado
    por enlace, el `maxLength` de la búsqueda y un formateador por llamada.
- **Verificación con Neon real (solo lectura, aprobada, sin registrar apuestas):** se abrieron `/stats`, `/salud` y
  `/equipos`; el servidor registró solo GET.
  - **Incidente:** `preview_start` abrió `/` al arrancar, y sus `HEAD /` renderizaron Inicio. El motor intentó leer
    partidos (`API PLAN LIMIT … fixtures_date_2026-11-27, Falling back to Poisson`). Es la misma lectura de Inicio
    aprobada en F3, que puede escribir la caché de predict y gastar consultas de API-Football. **Para la próxima:**
    `launch.json` solo acepta el origen (siempre abre `/`), así que contra Neon real hay que arrancar `next dev` sin la
    vista previa y abrir directo la ruta que se va a revisar.
- **Nota de entorno:** Turbopack en dev guardó en caché un CSS viejo y no vio clases nuevas de un archivo reescrito. Se
  resolvió borrando `.next/dev`.
- **Revisión de la PR #4 (sobre `app/actions.ts`, código de F3):**
  - **Dos envíos a la vez: mitigado.** Un candado en memoria por fecha, partido y mercado rechaza el segundo envío
    antes de descontar el bankroll ("Esta apuesta ya se está registrando"). Tiene test con dos pestañas. `shortcut:`
    cubre una sola instancia del servidor; entre instancias de Vercel hace falta un índice único en Neon (una
    migración, pedir aprobación).
  - **Rehacer el pick en el servidor: descartado.** La apuesta se hace en JugaBet y aquí se registra la cuota tomada,
    que puede diferir de la mostrada. Solo quien tiene el código de escritura puede enviar. Además, rehacerlo llamaría a
    `/api/predict` dentro de la acción: si la caché no coincide con los filtros de la página, son minutos de cálculo y
    consultas de API-Football.
- **Pendientes para F5:**
  - **Recalibrar el modelo:** +20,5 pp de optimismo, con muestra suficiente en Goles más/menos, Doble oportunidad y Goles
    del 1.er tiempo. Doble oportunidad pierde −9 pp contra lo implícito.
  - **Reconstruir los perfiles de equipo:** están en 1 o 2 partidos. Es `POST /api/teams/profiles` o el cron
    `profile-snapshots`, y es escritura: pedir aprobación.
  - **Córners y tarjetas:** sin muestra para validarlos, así que siguen marcados como heurísticos.
  - **CLV:** 7,1 % con 85 comparaciones. Revisar si se toma la cuota tarde o si el snapshot de cierre está bien.
  - **Cron de precalentamiento:** propuesta arriba, se activa en F7.

### 2026-11-29 — F5 en curso: diagnóstico (paso 0, solo lectura)
- **Rama:** `f5-model-quality` sale de `f4-analytics` (PR de F1 a F4 abiertas: rama apilada).
- **Lectura de Neon:** solo `SELECT`, con un script que rechaza cualquier otra cosa; vive en el scratchpad, fuera del repo.
- **Los crons del v1 no escriben a diario (contradice la premisa de F5).**
  - `ModelWeightsConfig.updatedAt` = **2026-11-08 17:14 UTC**. `saveModelWeights` hace upsert en cada corrida de
    `/api/cron/calibrate`, así que la calibración no corre desde esa fecha. La hora tampoco calza con las 05:15
    del cron, sino con una corrida manual. El `calibratedAt` del JSON va 3 h por detrás del `updatedAt`
    (hora de Chile escrita como UTC).
  - `TeamProfileSnapshot` tiene su último `asOfDate` el **2026-10-01**, escrito ese día a las 16:56 UTC. Las fechas van
    cada 2 días (09-23, 09-25…): es el backfill de `scripts/materialize-snapshot-window.ts`, no el cron de las 04:30.
  - El último `MatchFixture` FT es del 2026-10-31 y el último ticket del 2026-11-08: **no hay datos liquidados nuevos
    desde entonces**. Lo más probable es que el v1 en Vercel no tenga los crons activos (en el plan Hobby, el
    `0 */2 * * *` de settle no se admite). Sin acceso a Vercel no se puede confirmar: hay que revisarlo en F7.
- **Qué ajusta `runOperationalCalibration`:**
  1. Factores Brier por liga, mercado y equipo (`learning-engine`).
  2. El tuner por ROI (`probabilityScale`, `minOdds`, `minProbabilityBoost` por liga; `weight`, `minProbability` y
     `disabled` por mercado).
  3. Todo eso se guarda en `ModelWeightsConfig`, más `brierCalibrationFactor` en `TeamProfile`.
- **Por qué no corrige el +20,5 pp, aunque corriera:**
  - **Brier mide la calibración por un camino ciego a este sesgo.** Con p ≈ 0,92 y acierto 0,71, el Brier medio es
    **0,2453**, justo bajo el umbral de "sobreconfiado" (`BRIER_OVERCONFIDENT = 0,25`). Más de 1,5 (p 0,937, acierto
    0,767, +17 pp) tiene BS 0,2036. Como queda bajo 0,20 o cerca, la regla lo empuja **hacia 1**, no hacia abajo.
  - Cuando sí dispara, recorta un 3–8 % con EMA 0,2 (≈ 1 % por corrida), con tope en 0,85. Ese tope no alcanza para
    llevar 0,92 a 0,71.
  - El factor Brier de los 15 mercados en Neon está en 1 salvo tres (0,94, 1,012 y 1,036): en la práctica, sin corrección.
  - El tuner por ROI escala por liga (0,88–1,0), pero la probabilidad sigue topada por `MODEL_PROB_CEILING` y el pick se
    elige como el más probable de muchos: escalar no corrige el **sesgo de selección** de quedarse con los extremos.
- **Perfiles de equipo en 0–2 partidos (374 filas: 279 con 0, 77 con 1, 18 con 2):**
  - **Causa:** las **471** filas terminadas de `MatchFixture` tienen `leagueId = "unknown"`.
    `updateTeamProfilesFromSettledMatches` (la que usan `POST /api/teams/profiles` y la liquidación) llama a
    `buildTeamEventsFromFixtures` sin `leagueFilter: false`, y el filtro de liga de origen descarta **todas** las filas.
    `materializeMatchdaySnapshots` sí pasa `leagueFilter: false`, con un comentario que avisa de esto. Por eso los
    snapshots llegan a 8 partidos y los perfiles no.
  - Los 1–2 actuales vienen de escrituras antiguas o de los parches de flags (`patchTeamProfileFlags`,
    `bulkUpdateAdvancedMetrics`), que crean filas con 0. Reconstruir con el código actual no arregla nada: el arreglo
    va primero en `lib/team-profiler.ts`.
  - **Escritura reciente:** 114 perfiles con `updatedAt` 2026-11-29 01:xx UTC, durante la sesión de F4 (el incidente
    de `preview_start` que renderizó Inicio). Fueron flags automáticas, no estadísticas.
- **Freshness** (`SELECT max(...)`):

  | Tabla | Último dato | Filas |
  |---|---|---|
  | `TeamTimesfmForecast` | `asOfDate` 2026-10-01 (escrito 2026-10-01 16:58 UTC) | 313 |
  | `RefereeProfile` / `RefereeLeagueStat` / `CompetitionCardBaseline` | 2026-09-03 16:28 UTC | 56 / 20 / 1 |
  | `TeamProfileSnapshot` | `asOfDate` 2026-10-01 | 5.349 |
  | `ModelWeightsConfig` | 2026-11-08 17:14 UTC | 1 |

- **Historial para el análisis:** `Prediction` (por selección) tiene 732 liquidadas (520 ganadas, 212 perdidas, 7 nulas)
  entre 2026-08-12 y 2026-10-31. 416 tienen `closingOdds`. p media 0,915, acierto 0,710.

### 2026-11-29 — F5 cerrada
- **Rama apilada:** `f5-model-quality` sobre `f4-analytics`. Diagnóstico de solo lectura en la entrada anterior.
- **Workflows (solo `workflow_dispatch`, `schedule` comentado hasta F7, `dry_run: true` por defecto):**
  - `timesfm-forecast.yml` usa **`--direct-db`** con el secret `DATABASE_URL`. El script ya lo necesita para leer las
    series de `TeamProfileSnapshot`, y `BASE_URL` apunta al v1 hasta el corte. Sin `BASE_URL` en el job, si falla la
    escritura directa, el respaldo cae a localhost y falla visiblemente en vez de postear al v1.
  - `ingest-referees.yml`: liga, temporadas y presupuesto como entradas (por defecto: Premier 2024 y 40 consultas).
- **Bugs arreglados en código:**
  - **TimesFM escribía 0,0 en córners y tarjetas** cuando la serie estaba vacía, en las 313 filas del 2026-10-01.
    `secondary-markets` lo tomaba como dato: el índice de intensidad de tarjetas quedaba en 0 y la λ de tarjetas se
    anulaba (sesgo a "menos de"). El script deja NULL y `rowToSnapshot` lee ≤ 0 como faltante
    (`verify-timesfm-engine`, caso 6).
  - **`ingest_referees.py` no protegía la cuota compartida:** iba a 4 consultas/s y no contaba las de `fixtures`.
    Ahora pausa 6,5 s entre consultas (10/min) y `--max-calls` es un presupuesto total, 40 por defecto.
  - **Perfiles de equipo:** `updateTeamProfilesFromSettledMatches` pasa `leagueFilter: false`, igual que los snapshots.
    Con el código anterior, la reconstrucción usaba 0 equipos.
- **Calibración por mercado** (`npx tsx scripts/analyze-calibration.ts`, solo lectura, fuera de `npm run verify`).
  Selecciones liquidadas de `Prediction`: 730 con cuota real y 2 con `POISSON_FAIR_ODDS`. Sesgo = p media − acierto.

  | Grupo (cuota real, toda la muestra) | n | p modelo | implícita | acierto (IC 95 %) | sesgo pp | Brier | log-loss |
  |---|---|---|---|---|---|---|---|
  | Total | 730 | 91,5 | 73,4 | 71,1 (67,7–74,3) | +20,4 | 0,245 | 0,814 |
  | Goles más/menos | 400 | 92,1 | 75,0 | 75,3 (70,8–79,2) | +16,9 | 0,214 | 0,748 |
  | Doble oportunidad | 158 | 92,2 | 74,8 | 65,8 (58,1–72,8) | +26,4 | 0,289 | 0,951 |
  | Goles 1.er tiempo | 82 | 90,0 | 71,2 | 72,0 (61,4–80,5) | +18,0 | 0,240 | 0,765 |
  | Ambos marcan | 29 | 89,2 | 65,4 | 55,2 (37,5–71,6) | +34,0 | 0,366 | 1,092 |
  | 1X2 | 25 | 89,4 | 65,6 | 64,0 (44,5–79,8) | +25,4 | 0,275 | 0,792 |
  | Goles de un equipo +1,5 (heur.) | 25 | 89,6 | 64,9 | 64,0 (44,5–79,8) | +25,6 | 0,298 | 0,900 |
  | Córners (heur.) | 4 | 82,6 | 57,2 | 25,0 (4,6–69,9) | +57,6 | 0,519 | 1,365 |

  - **Reliability:** no es monótona. El tramo 93–96 % acierta 91,8 % (n 49), pero ≥ 96 % acierta 78,3 % (n 157) y
    90–93 % acierta 66,7 % (n 276). Una Platt de dos parámetros no converge o da pendiente ≈ 0,4: dentro del tramo
    elegido, la p cruda casi no ordena.
  - **Régimen:** desde la semana del 2026-09-07 rige `MODEL_PROB_CEILING = 0,92`. Las picks pasan a cuotas más altas
    (implícita de 0,80 a 0,66), así que la calibración se ajusta solo con ese régimen (`--from=2026-09-07`, n 257,
    sesgo +26,9 pp).
  - **CLV (7,1 %): el cierre está mal medido, no se toma tarde la cuota.** De 416 cierres, el 94,7 % es igual a la
    cuota tomada. La captura ocurre unos 14 min después del pick y unas 6 h antes del kickoff (medianas). Solo 134
    caen en la ventana [−3 h, +30 min] del kickoff. `snapshotClosingOdds` solo corre cuando alguien pide predicciones,
    y las cuotas salen de caché. Además, `computeClvRate` cuenta los empates como fallos.
- **Corrección elegida: temperatura por familia** (`lib/probability-calibration.ts`): p = σ(b·logit p_cruda), con b por
  familia encogido hacia el global (pseudo-conteo 30). Es continua, trata igual p y 1 − p, y no necesita pesos en Neon.
  El offset en logit, igual de simple, extrapolaba mal: un empate de 9 % bajaba a 2 %.
  - **Backtest out-of-sample** (régimen actual; entrenar antes del corte y medir después), log-loss · sesgo en pp:

    | Corte (train/test) | Sin corrección | Implícita | Offset global | Temperatura global | **Temperatura por familia** |
    |---|---|---|---|---|---|
    | 09-14 (98/159) | 0,823 · +22,3 | 0,618 · −1,2 | 0,658 · −11,0 | 0,658 · −12,2 | **0,648 · −11,1** |
    | 09-21 (196/61) | 0,927 · +26,8 | 0,648 · +3,6 | 0,660 · +1,2 | 0,654 · −0,4 | **0,642 · −0,6** |
    | 10-01 (202/55) | 1,015 · +31,0 | 0,671 · +7,8 | 0,677 · +7,0 | 0,675 · +4,8 | **0,659 · +4,6** |

  - **Constantes** (toda la muestra del régimen): global 0,244; goles 0,309; 1.er tiempo 0,356; 1X2 0,262;
    equipo +1,5 0,250; córners 0,221; ambos marcan 0,136; doble oportunidad 0,113. Una p cruda de 0,92 en goles pasa
    a ≈ 0,68.
  - **Cómo se aplica:** `modelProbability` es la calibrada, y la usan value, edge, Kelly y la UI. `rawProbability`
    queda para los pisos de `minProbability` (0,80–0,92). Lo fijan `verify-calibration` (nuevo, en `npm run verify`),
    `verify-parlay-ranking` y `verify-monopoly-engine` (combinada fun: de 10 a 15 patas, todas con value).
  - **Decisión de Jaime: filtro honesto.** Una pick segura necesita +3 % de value sobre la p calibrada, así que
    **Inicio quedará vacío casi todos los días.** Con temperatura, las que sobreviven en test son 6–7 por corte y
    también pierden: **no hay ventaja demostrada en ningún subconjunto.** El vacío de Inicio ahora dice "sin ventaja
    sobre la cuota".
- **Decisión por mercado:**
  - **Doble oportunidad:** sale de las picks seguras por los datos. Pierde −9 pp contra la implícita (IC 58–73 % frente
    a 74,8 %) y su b de 0,113 deja 0,92 en 0,57, que nunca supera el value con cuotas bajo ~1,8.
  - **Córners, tarjetas y goles de un equipo +1,5 (heurísticos):** fuera de las picks seguras
    (`!marketFamily(market).heuristic` en `isSafePick`) hasta tener 30 o más liquidados. Siguen calculándose.
  - **Goles, 1.er tiempo y 1X2:** siguen, con el filtro honesto.
  - **Picks sin cuota real (`POISSON_FAIR_ODDS`): fuera de las picks seguras** (decisión de Jaime, 2026-11-29, tras
    `/ponytail-audit`). Antes se saltaban el value (F3): con el filtro honesto habrían sido las únicas en Inicio, y su
    ventaja no se puede medir. Se quitó la excepción: una cuota justa es 1/p, da 0 % de value y nunca pasa. Lo fija
    `verify-calibration` (caso 6). Siguen calculándose en la lista de mercados.
- **Escrituras en Neon** (todas aprobadas por Jaime en el chat el 2026-11-29; respaldo de 7 tablas en JSON en
  `D:\Proyectos\careweapredictions-backups\2026-11-29-f5\`):

  | Qué | Cuándo (UTC) | Filas | Cómo revertir |
  |---|---|---|---|
  | `timesfm_forecast.py --direct-db` (local) | 2026-11-29 03:42 | +313 en `TeamTimesfmForecast` con `asOfDate` 2026-11-29, córners y tarjetas NULL | `DELETE FROM "TeamTimesfmForecast" WHERE "asOfDate" = '2026-11-29'` |
  | Reconstrucción de `TeamProfile` con el código de la v2 (script local) | 2026-11-29 03:43 | 316 actualizadas (432 partidos), de 0–2 a 1–8 partidos; 58 siguen en 0; 25 pasan la compuerta de 4 por localía | Restaurar los agregados desde `TeamProfile.json` |

  - **Sin escribir:** `ModelWeightsConfig`, las tablas de árbitros, migraciones, `/api/auto-tune` y los crons.
  - **API-Football:** 6 consultas del dry-run de árbitros (Premier 2024), aprobadas.
- **Pendientes para F6/F7:**
  - **Crons del v1 en el corte:**
    - `/api/cron/calibrate` sale del v1 y no se reemplaza tal cual: el Brier de los factores no ve este sesgo y la
      calibración vive en código.
    - `/api/cron/profile-snapshots` se reemplaza por el de la v2 (alimenta TimesFM y los perfiles).
    - `/api/cron/settle` se apaga en el v1 antes de activar el de la v2.
    - Confirmar en Vercel por qué no corren desde 2026-11-08 (el `0 */2` de settle no se admite en Hobby).
  - **Árbitros:** el run real reemplaza los agregados de cada árbitro con la muestra de esa corrida. Antes de un run
    real, agregar desde `RefereeMatchRecord`. El plan gratis (100/día) solo da temporadas viejas: confirmar el plan.
  - **Perfiles cortos:** `MatchFixture` solo guarda partidos con pick. Para tener 10 partidos por equipo hay que ingerir
    el calendario completo (consultas de API-Football).
  - **CLV:** capturar el cierre con un cron cerca del kickoff y sin caché (F7, gasta cuota). Excluir los empates del
    conteo.
  - **Dos escalas en `Prediction.modelProbability`:** cruda antes de F5 y calibrada después. Recalibrar siempre con
    `--from=<fecha del corte>` y multiplicar el b residual. A futuro, una columna `rawProbability` (migración, pedir
    aprobación).
- **Cierre:** `tsc` y `lint` limpios (0 errores; los 17 warnings son previos), `npm run build` bien,
  `npm run verify` 41/41 y Playwright 85 pasan (1 omitido a propósito). `/ponytail-audit`: 5 hallazgos; el 1 (picks con cuota estimada) quedó resuelto y el resto está en
  pendientes arriba. `graphify update .` hecho.

### 2026-11-29 — F6 cerrada
- **Rama apilada:** `f6-quality` sale de `f5-model-quality`, porque las PR de F1 a F5 siguen abiertas. La PR va a `main` e
  incluye F1 a F5 hasta que esas se fusionen.
- **Sin escrituras en Neon ni consultas a API-Football.** Toda medición (Playwright, axe, Lighthouse, `impeccable detect`)
  corrió con los fixtures de `e2e/data.ts`, con `DATABASE_URL` y `DIRECT_URL` a `127.0.0.1:9` y claves falsas.
- **Build local con fixtures (aprobado por Jaime en el chat antes de tocar la guarda):**
  - `E2E_BUILD=1 next build` hace que `next.config.ts` inyecte la constante `E2E_BUILD` en el bundle, compile a
    `.next-e2e` (nunca la carpeta que se despliega) y **falle si ve `VERCEL`**. En runtime, `dataSource()` además exige
    `E2E_FIXTURES=1` y que no exista `VERCEL`.
  - Un build normal inyecta `E2E_BUILD=""`: la rama de fixtures se elimina al compilar. Comprobado: `"e2e scenario"`
    aparece 0 veces en `.next/` y 2 en `.next-e2e/`. La acción de registrar usa la misma fuente simulada.
  - `instrumentation.ts` ya no purga la caché de la BD cuando `E2E_FIXTURES=1` (antes lo intentaba contra la URL falsa).
  - Para medir a mano: `E2E_BUILD=1 npx next build`, después `E2E_BUILD=1 E2E_FIXTURES=1 DATABASE_URL=… npx next start -p 3200`.
    **Detener el servidor antes de recompilar:** un `next start` vivo sirve HTML viejo que apunta a chunks borrados
    (sin JS, TBT falso). Pasó una vez y esa medición se descartó.
- **CI y Playwright:**
  - **Proyectos:** Chromium empaquetado con el viewport y UA de `Desktop Edge` y `Pixel 7`. Se descartó `msedge` en el
    runner: es el mismo motor Blink, instalarlo alarga el job y Lighthouse ya mide con Edge real.
  - **La suite corre contra `next build` + `next start`** (el `webServer` compila el build con fixtures). Se fueron los
    60 s por test de F3: timeout por defecto de 30 s, y el test `slow` (20 s de espera) usa `test.slow()`. La suite
    completa tarda 1,7 min en local (antes, 2,3 min o más sobre `next dev`).
  - Reporte HTML como artifact en cada corrida no cancelada (`playwright-report/` + `test-results/`, 14 días).
    `retries: 1` solo en CI.
  - **Tests nuevos:**
    - `smoke.spec.ts`: las 6 vistas × 2 temas × 2 viewports, con `h1`, sin errores de consola y axe;
    - `/lab` da 404 en producción;
    - `keyboard.spec.ts`;
    - orden de tablas y enlace equipo → picks;
    - el test `slow` falla ante un `TimeoutError` o un error de transición.
  - **Se borró `lab.spec.ts`:** `/lab` es solo de desarrollo y la suite mide lo que se despliega.
  - **Resultado:** 120 pasan, 2 omitidos a propósito, sin dependencia de orden (`fullyParallel`):
    - "stake mayor que 0" en el teléfono: la rueda solo ofrece montos positivos;
    - "la rueda responde a las flechas" en escritorio: escritorio escribe el stake.
  - **Flaky arreglado:** "segundo envío bloqueado". En producción la acción termina antes del tercer clic y el botón
    ya no está. Ahora el tercer intento se hace en un solo paso dentro de la página (un botón deshabilitado lo ignora),
    `actions` sigue exigiendo un envío y el test pasa 16 de 16 repetido.
- **Accesibilidad:**
  - **axe** (`@axe-core/playwright`, nueva en la tabla) con wcag2a/aa, 21a/aa y 22aa: **0 serious/critical** en todas las
    rutas, ambos temas y ambos viewports. El escaneo se repite hasta 8 s, porque Motion mantiene los fundidos de
    opacidad con movimiento reducido y una sola pasada podía caer a mitad de uno.
  - **Corregido por axe:**
    - el detalle de la isla en `card-foreground/50` no pasaba AA en claro; ahora es `muted-foreground`;
    - el `aria-label` del logo y el de la píldora de avisos no contenían el texto visible (WCAG 2.5.3).
  - **Teclado:** el recorrido manual quedó como test, así no depende de repetirlo a mano. En cada ruta y en ambos temas:
    - Tab de principio a fin: primero "Saltar al contenido", después header → contenido → Dock/barra, y Shift+Tab
      vuelve igual;
    - anillo de foco visible en cada parada;
    - Enter en "Saltar al contenido" lleva al contenido;
    - Escape cierra la hoja y el foco vuelve al botón que la abrió;
    - las flechas mueven la rueda.
  - **Dos bugs reales que encontró el test de teclado:**
    - **La lista de avisos nunca mostraba foco:** en Tailwind v4, `outline-none` fija `--tw-outline-style: none` y
      anula `focus-visible:outline-2`. Se corrigió con `outline-solid` y offset hacia adentro.
    - **Al cerrar la hoja el foco caía en `body`:** la hoja no tiene `DialogTrigger`, así que Radix no tenía adónde
      volver. Ahora se guarda el elemento que la abrió.
  - **Lector de pantalla:** NVDA y TalkBack no se pudieron correr en esta sesión. Se revisó el árbol accesible
    (`ariaSnapshot`) de Inicio, Stats y Salud en Pixel 7:
    - las cifras de Number Flow se leen como texto (`+$7.500`, `72,3%`);
    - los gráficos llevan `aria-hidden`, con su tabla (`caption`) o un resumen sr-only;
    - los anillos son `img` con "40 de 30 cierres";
    - el bankroll y la cuota son `status`, y `aria-current` lo prueba `shell.spec`.
    - **Corregidos:** "CórnersHeurístico" se leía pegado y el yield usaba `-` donde la ventaja usa `−`.
    - **Pendiente para Jaime:** una pasada real con NVDA y con TalkBack.
  - **Contraste:** `verify-contrast` cubre los tokens. Se revisaron los colores fijos de los componentes vendorizados:
    - el date pill y el vidrio del tooltip pasaron de zinc a tokens;
    - se borraron la demo de la isla (zinc) y los colores de muestra de la Activity Card (no se usaban);
    - quedan `#000` en máscaras CSS (solo alfa) y los defaults de Border Beam y Grid, que siempre se sobrescriben.
  - **Etiquetas visibles del Dock: siguen descartadas.** No hay datos de uso para volver a evaluarlas (la app no
    registra analítica). El Dock tiene nombre accesible y muestra la etiqueta al pasar el mouse y al enfocar; la barra móvil muestra la palabra.
  - **cramped-padding del pick del día: resuelto.** Era un envoltorio con borde y sin padding alrededor del bloque con
    padding. Ahora es un solo elemento y se ve igual.
- **Rendimiento (Lighthouse 13.6 móvil por defecto, Edge 158 vía `--port`, una instancia precalentada, mediana de 3):**
  - **Hallazgo de medición:** con Edge lanzado en frío, 2 de cada 3 corridas meten una tarea "Unattributable" de
    1–2,8 s en el hilo principal, sin eventos hijos. Infla el TBT a 1,3–3 s y la nota baja a 70–75. Con Chromium
    (92–94) y con Edge precalentado no aparece, así que es ruido de Edge, no de la app.

    | Ruta | Antes (Perf · TBT · JS) | Después | Accesibilidad |
    |---|---|---|---|
    | `/` | 91 · 383 ms · 350 KB | **98** · 151 ms · 277 KB | 100 → 100 |
    | `/historial` | 90 · 408 ms · 385 KB | **98** · 154 ms · 311 KB | 100 → 100 |
    | `/stats` | 89 · 432 ms · 391 KB | **96** · 234 ms · 317 KB | 100 → 100 |
    | `/salud` | 88 · 478 ms · 374 KB | **97** · 191 ms · 300 KB | 100 → 100 |
    | `/equipos` | 96 · 217 ms · 319 KB | **99** · 104 ms · 245 KB | 100 → 100 |
    | `/equipos?equipo=2323` | — | **99** · 93 ms · 245 KB | 100 |

    LCP 0,9–1,0 s y CLS 0,002 en todas, antes y después. El "antes" es el mismo árbol con zod completo, el único cambio
    de rendimiento. La primera medición "con equipo" de F6 usaba `?equipo=Colo-Colo`, que es la lista: el parámetro es
    el id.
  - **Lo que movió la aguja:** el chunk de 90 KB que bajaba en cada ruta era **zod v4 completo con todos sus locales**,
    que el header usaba para validar `/api/bankroll` y `/api/quota`. Ahora usa `zod/mini` (misma librería, otro
    entry point) y bajan unos 73 KB por ruta. `app/actions.ts` sigue con zod completo: corre en el servidor.
  - **Revisado sin cambios:**
    - **Fuentes:** `next/font` ya hace el subset latin, `display: swap` y el preload, y el LCP es de 0,9 s.
    - **d3 de Bklit:** ya viene separado por ruta (Inicio y Equipos no lo cargan).
    - **Imágenes:** no hay; los íconos son SVG de Lucide.
    - **CLS de los esqueletos:** 0,002.
  - **TimeoutError del View Transition: confirmado que no aparece.** El test `slow` carga Inicio con 20 s de espera y
    sale a Historial mientras calcula, en ambos proyectos y sobre el build de producción. Falla si hay un error de
    consola con `TimeoutError` o `transition`, y pasa.
  - **Warning de build arreglado:** `loadHistoricalDataFromJsonFile` recibía la ruta del archivo desde el body de
    `POST /api/model/calibrate`. Con eso se podía leer cualquier archivo del servidor, y la ruta variable hacía que
    Turbopack trazara **todo el proyecto** dentro del deploy. Ahora lee solo `config/training-export.json`, y el build
    queda sin warnings.
- **`/impeccable audit`** (informe en `.impeccable/audit/`, fuera del repo):
  - **Nota:** 20/20 tras las correcciones de arriba (3 P1, 2 P2).
  - **P3 aceptados:** 13 px en chips densos (isla, badge, botón sm) y `#000` en máscaras.
  - **`impeccable detect`:** solo la `marquee` aceptada, en 7 vistas × 390 y 1440, y 0 hallazgos en las fuentes salvo
    esos advisory.
- **Pendientes de F4:**
  - **Orden de tablas por columna: resuelto.** Stats y Salud ordenan por `?orden=columna` o `?orden=columna-asc`:
    - con `aria-sort`, y funciona antes de hidratar;
    - en Stats se combina con el periodo;
    - una URL editada vuelve a ordenar por muestra.
  - **Enlace equipo → picks: resuelto.** "Ver picks de {liga}" lleva a `/?liga=<id>` cuando Inicio puede filtrar por esa
    liga.
  - **Ticks "$5 K" frente a "$20 k": resuelto.** Los datos `es` de ICU escriben "K" con 4 dígitos y "k" con 5 o 6.
    `components/format.ts` trae `clpCompact` (una sola mayúscula, signo menos real), y `signedPct` pasa a usar `−`
    como `pp` y `signedClp`. Los dos tienen casos en `verify-analytics`.
  - **Filtro de periodo en Salud: descartado.**
    - `buildAlgorithmHealthReport()` no recibe fechas y lee todo `Prediction`: filtrar exige tocar el backend.
    - Las métricas de Salud se juzgan por muestra (30 y 300), y una ventana de 30 días nunca la alcanza.
    - El cambio de régimen ya se maneja con `--from` en la calibración (F5).
- **`/ponytail-audit`** (carga supuesta: un usuario y crawlers sobre un deploy público):
  - **Corregido (bugs reales, con `verify-route-auth` offline en `npm run verify`).** Cinco rutas escribían sin auth:
    - **`PATCH /api/stats/summary { action: "clear" }` borraba todas las apuestas;**
    - `POST /api/bets/sync-outcomes` escribía resultados enviados por quien llamara;
    - `POST` y `PATCH /api/teams/profiles`;
    - `POST` y `GET /api/settle`, que liquida y gasta cuota de API-Football, también con el GET de un crawler.

    Todas usan `requireMutationAuth`, igual que `/api/stats`. La UI de la v2 no llama ninguna. El v1 tiene su propia
    copia y no cambia.
  - **Corregido:** la ruta de archivo desde el body (arriba).
  - **Para F7:**
    - `GET`/`POST /api/predict`, `/api/parlay`, `/api/matches` y `POST /api/results` siguen públicos y gastan cuota de
      API-Football (100 por día). La UI lee predict en proceso, no por HTTP: en el corte, cerrarlos con bearer o un
      límite.
    - Registrar una apuesta descuenta el bankroll y después guarda el ticket, sin transacción (Neon HTTP). Un crash
      entre los dos pasos deja el stake descontado sin ticket; los errores normales sí devuelven el stake.
    - `instrumentation.ts` corre dos `DELETE` de caché en cada arranque en frío de cada instancia. Son idempotentes y
      baratos; se aceptan.
- **`/ponytail-debt`** (17 `shortcut:` y `ponytail:`): ninguno se resolvió en F6.
  - **Dependen de F7:**
    - el candado de `app/actions.ts` por instancia, que necesita un índice único (migración, pedir aprobación);
    - la pausa fija del código de escritura, que basta con un código largo y aleatorio (anotado en el checklist).
  - **Necesita tocar el backend:** `source.ts` ve una caída de Neon como "ningún equipo".
  - **Decisiones del modelo** (F6 no cambia el modelo): la temperatura ajustada solo con picks y las independencias
    Poisson de friction, phase2 y parlay. También los heurísticos de secundarios y TimesFM sin GPU, y los
    `upsert` evitados por Neon HTTP.
- **Lint:** 0 errores y 0 warnings (había 17).
  - **7 por la convención `_`:** `argsIgnorePattern`, `varsIgnorePattern` e `ignoreRestSiblings` para valores
    descartados a propósito (`_op`, `_Input`, `_exit`, `_settledCount`, `_currency`).
  - **5 `exhaustive-deps` de Bklit:** se apagan junto a las otras reglas de vendorizados. Sus efectos dependen de
    valores derivados a propósito, y "arreglarlos" relanza las animaciones de entrada.
  - **5 eran código muerto y se borraron:**
    - `draw` en `fixture-context`;
    - `cachedMtimeMs` y `statSync` en `model-weights`;
    - el reexport `ALLOWED_LEAGUE_IDS`;
    - un import y una variable en dos scripts.
- **Poda (lista aprobada por Jaime en el chat; knip vía npx con `scripts/**` y `e2e/**` como entradas, más grep y
  graphify).** Sale −1.635 líneas en `lib/`, `config/` y `types/`, y unas 1.800 en total con la demo de la isla y
  `EmptyScreen`.
  - **Archivos borrados:** `lib/monopoly-roster.ts` y `types/leagues.ts`.
  - **Exports borrados** (definiciones o reexports muertos, en 5 vueltas hasta que no quedó nada huérfano):
    - historial del v1 en localStorage: `loadBets`, `saveBets`, `addBetFromParlay`, `addBetFromSinglePick`,
      `updateBetStatus`, `replaceBets`, `mergeLocalWithDbTickets`, `remapLocalBetId`, `deleteBetById`,
      `clearHistory`, `unsyncedLocalBets`, `historyTicketFingerprint`, `findExisting*`,
      `collectRegisteredIndividualPickKeys`, `individualPickKey`, `isLotteryBet`, `countSettledByStrategy`,
      `compute{Summary,BankrollSeries,MarketBreakdown,StrategyBreakdown,LeagueBreakdown}`, `formatSignedCLP`,
      `countLegHits`, `timeframeFromStrategy`;
    - liquidación del lado del cliente en `result-checker`: `updatePendingBets`, `applyFixture*`,
      `collectPending*`, `formatLegMatchStatus`;
    - `lib/utils`: `formatCLP`, `formatOdds`, `formatPercent`, `formatKickoff`, `parseStakeCLP`, `formatStakeInput`;
    - `bet-db`: `recordBetFromParlay`, `recordSafePicks`, `updateTicketStatusInDb`;
    - más unos 40 sueltos en `api-football`, `context-engine`, `poisson`, `referee-engine`, `tuning-config`,
      `value-finder`, `filters`, `phase2-markets`, `season-mapper`, `builder-modes` y otros.
  - **`/api/parlay` se queda:** quitarla no libera ningún módulo (todo lo que usa lo comparte con predict), y el v1
    podría llamar esa URL.
  - **Dependencias:** sale `@types/ws`. Los otros hallazgos de depcheck son falsos positivos: `tw-animate-css` y
    `shadcn` se importan desde CSS, y `tailwindcss` y `@tailwindcss/postcss` desde postcss.
- **Cierre:**
  - `tsc` 0 errores, `lint` 0 errores y 0 warnings, `npm run build` sin warnings, `npm run verify` 42/42;
  - Playwright 120 pasan y 2 omitidos a propósito, en local;
  - CI en la PR;
  - `graphify update .` hecho.
- **Checklist para F7:**
  - **Variables en Vercel (v2):** `DATABASE_URL` y `DIRECT_URL` (Neon), `FOOTBALL_API_KEY`, `CRON_SECRET` y
    `APP_WRITE_PASSCODE` (largo y aleatorio: la pausa no es un límite de intentos). Opcionales: `FOOTBALL_DATA_API_KEY`
    (backtest) y `API_FOOTBALL_DAILY_LIMIT`. **Nunca `E2E_BUILD` ni `E2E_FIXTURES`:** el build falla con `E2E_BUILD`
    en Vercel, y en runtime `VERCEL` bloquea los fixtures.
  - **Secrets de GitHub para los workflows** (`timesfm-forecast`, `ingest-referees`, `ingest-advanced-stats`):
    `DATABASE_URL`, `FOOTBALL_API_KEY`, `CRON_SECRET` y `BASE_URL` (hoy apunta al v1; cambiarlo a la v2 en el corte).
  - **Crons:** `vercel.json` de la v2 **ya declara** `cron/settle` (`0 */2 * * *`, que no se admite en Hobby),
    `cron/profile-snapshots` y `cron/calibrate`. Hacer en orden:
    1. Apagar los crons del v1 antes del primer deploy de la v2.
    2. Sacar `cron/calibrate` (F5: el Brier no ve el sesgo).
    3. Ajustar el horario de settle al plan.
    4. Decidir el precalentamiento de predict (F4).
    5. Decidir la captura de cierre para el CLV (F5).
  - **Rutas públicas que gastan cuota:** predict, parlay, matches y results (arriba).
  - **Migración a proponer:** índice único por fecha, partido y mercado en el ticket, para el candado entre instancias.
  - **Verificar en producción:** que Inicio, Stats, Salud y Equipos lean Neon, que registrar descuente y guarde, que
    `PATCH /api/stats/summary` responda 401 sin bearer y que `/lab` dé 404.

### 2026-12-02 — F7 cerrada
- **Producción:** https://careweapredictions-v2.vercel.app. Proyecto `careweapredictions-v2` en Vercel Hobby, equipo LCW
  (`lcw8`), región `gru1` junto a Neon `sa-east-1`, framework Next.js declarado en `vercel.json`. Repo conectado: cada push
  a `main` despliega. Deployment Protection solo cubre los previews; producción es pública y la protegen las guardas.
- **Corte, paso a paso (UTC; cada acción la aprobó Jaime en el chat):**

  | Cuándo | Paso | Qué |
  |---|---|---|
  | 2026-11-29 ~14:40 | 0 | PR #6 a `main` (merge commit `1dcf945`); las PR #1–#5 quedan fusionadas; CI verde |
  | 2026-11-29 14:52 | 1 | Migración `20261129120000_ticket_single_key` aplicada en Neon (respaldo JSON en `careweapredictions-backups/2026-11-29-f7`) |
  | 2026-11-29 ~15:20 | 1 | PR #7: bearer en predict, parlay, matches y results; `vercel.json` sin crons; rutas `warm-predict` y `closing-odds` |
  | 2026-11-29 15:27–15:42 | 2 | Proyecto creado por CLI y conectado al repo; Jaime cargó las variables; primer deploy |
  | 2026-11-29 15:54 | 2 | PR #8: el proyecto había quedado con el preset "Other" (todo 404); `"framework": "nextjs"` |
  | 2026-11-29 16:00–16:03 | 3 | Verificación sin crons (abajo) |
  | 2026-11-29 16:05 | 4 | Workflow `Ingest advanced team stats` del v1 desactivado |
  | 2026-11-29 16:18 | 5 | PR #9: crons de Vercel y workflows programados; Jaime cargó los secrets de GitHub |
  | 2026-11-29 16:27 | 5 | PR #10: `closing-odds` cada 30 min (`warm-predict` no se activa) |
  | 2026-12-02 ~22:00 | 6 | Verificación con crons; Jaime quitó Vercel Authentication de producción |
  | 2026-12-02 22:12 | 7 | README del v1 marcado como legacy (`165a8bf`) y repo archivado |

- **El v1 nunca estuvo en Vercel.** La cuenta tiene un solo alcance (LCW) y ningún proyecto antes del corte. Eso cierra el
  pendiente de F5: los crons del v1 no "dejaron de correr" el 2026-11-08, nunca existieron; lo escrito en Neon salía de
  ejecuciones locales. Del v1 solo corría su workflow de GitHub, que fallaba a diario por un `BASE_URL` vacío.
- **Paso 3, sin crons:** 11 rutas sin bearer → 401, `/lab` → 404, `x-vercel-id: gru1::gru1`, 0 "e2e scenario" en el HTML
  y los 17 chunks de `/historial`. Historial, Stats, Salud, Equipos e Inicio leen Neon. **Sin probar:** el rechazo de un
  código de escritura incorrecto en producción: no hubo picks libres (filtro honesto de F5). Lo cubre
  `e2e/picks.spec.ts` ("Código incorrecto.") sobre el build de producción en cada CI; el código correcto quedó probado
  con los registros reales de Jaime.
- **Paso 6, con crons:**
  - `settle` liquidó los 4 pendientes el 30-11 y los 2 del 01-12 el 02-12: 0 duplicados, 556 tickets. El bankroll solo
    cambió con los débitos de los registros, nunca a la hora de `settle`.
  - `profile-snapshots` y TimesFM escriben a diario (snapshots y forecasts con `asOfDate` 2026-12-02).
  - `closing-odds` capturó 6 cierres. Los 5 tickets registrados desde la v2 llevan `singleKey`.
  - **Incidente:** Vercel Authentication quedó encendida en producción. Los crons de Vercel siguieron (son internos), pero
    `ingest-advanced-stats` falló 2 días (recibía el HTML del login) y `closing-odds` daba verde en falso (`curl --fail` no
    falla con un 302). Jaime la limitó a los previews; las dos corridas manuales pasaron. `closing-odds.yml` ahora exige 200.
  - Logs de Vercel: Hobby guarda una hora; en esa ventana, 0 errores.
- **Crons y workflows activos:**

  | Qué | Dónde | Horario (UTC) |
  |---|---|---|
  | `cron/settle` | Vercel | `0 8 * * *` (dispara dentro de la hora) |
  | `cron/profile-snapshots` | Vercel | `0 10 * * *` |
  | `ingest-advanced-stats` | GitHub | `0 4 * * *` |
  | `timesfm-forecast` | GitHub | `0 12 * * *` (escribe; la corrida manual es dry-run por defecto) |
  | `closing-odds` | GitHub | `*/30 * * * *` |
  | `cron/warm-predict` | — | lista, sin programar |
  | `ingest-referees` | GitHub | solo manual |

- **API-Football:** plan de 7.500 por día (el límite subió de 100 a 7.500 el 2026-11-29). Consumo real con la v2:
  622, 226, 160 y 631 consultas del 29-11 al 02-12, casi todo cálculos de Inicio. Los crons gastan poco: `settle` unas
  3–10, `closing-odds` 0–3; `profile-snapshots`, TimesFM y advanced-stats no usan API-Football. `warm-predict` sumaría
  un cálculo diario (60–230) y cabe, pero no se activó.
- **Migración:** `ticket_single_key` (`AccumulatorTicket.singleKey`, texto nullable con índice único). Sin `DROP`, 0
  duplicados previos. Rollback (revertir el código antes): `DROP INDEX IF EXISTS "AccumulatorTicket_singleKey_key";`,
  `ALTER TABLE "AccumulatorTicket" DROP COLUMN IF EXISTS "singleKey";` y borrar su fila de `_prisma_migrations`.
- **Secretos:** las variables de Vercel y los secrets de GitHub los cargó Jaime. La clave de API-Football apareció en el
  chat del corte; Jaime decidió mantenerla por ahora y cambiarla más adelante (en Vercel, y en GitHub si se activan los
  árbitros).
- **Plan de rollback (primera semana):**
  1. **Apagar la v2:** `gh workflow disable` sobre `ingest-advanced-stats`, `timesfm-forecast` y `closing-odds`; quitar
     `crons` de `vercel.json` y desplegar (o pausar el proyecto en Settings). Así no queda ningún liquidador activo.
  2. **Un deploy malo:** Vercel → Deployments → el deploy anterior → Instant Rollback.
  3. **Volver al v1:** `gh repo unarchive Jaime-SC/CareWeaPredictions`, revertir `165a8bf` y correrlo en local como antes.
     **Nunca con los crons de la v2 encendidos.** El v1 ignora la columna `singleKey`, así que la migración puede quedarse.
- **Pendientes para F12 (o de Jaime):**
  - Cambiar la clave de API-Football cuando Jaime lo decida.
  - Pasada real con NVDA y TalkBack (F6), sin prioridad.
  - Árbitros: agregar desde `RefereeMatchRecord` antes de su primer run real (F5).
  - `warm-predict`, si Inicio se siente lento a primera hora.
  - Un ticket del 2026-11-29 se escribió sin `singleKey` desde un proceso local con el reloj adelantado: no correr el v1
    ni `next dev` contra Neon con los crons de la v2 activos.
  - Una entrada de bitácora de F7 escrita fuera de esta sesión estaba desactualizada y se descartó.

### 2026-12-02 — F8 en curso: diagnóstico (paso 1, solo lectura)
- **Rama:** `f8-bankroll` desde `main` (F7 fusionada). Tauri pasa a F12 por decisión de Jaime: primero el bankroll.
- **Causa:** el stake se descuenta al registrar (`app/_server/source.ts` → `debitBankrollTotal`), pero nada acredita al
  liquidar. `settlePendingTickets` (`lib/settlement.ts`, usado por `cron/settle` y `api/settle`) y
  `syncOutcomesFromHistory` (`lib/bet-db.ts`, usado por `bets/sync-outcomes`) solo cambian `status`; ninguno llama a
  `adjustBankrollTotal`. `refundBankrollTotal` solo corre si el registro falla. Los VOID tampoco devuelven el stake.
- **Neon (SELECT, sin escrituras), `AccumulatorTicket` al 2026-12-02:**

  | Estado | Tickets | Stake (CLP) | Pago (CLP) |
  |---|---|---|---|
  | WON | 365 (361 Segura, 4 Diversión) | 44.777 | 66.060 |
  | LOST | 154 Segura (más los de Diversión) | 23.646 (Segura) | 0 |
  | VOID | 6 Segura | 450 | 450 |
  | PENDING | 3 Segura | 5.475 | 9.481 |

  - Desde el corte de la v2 (2026-11-29 16:00 UTC): **1 WON sin acreditar, pago 5.250 CLP.**
  - Antes del corte: 364 WON (pago 60.810) y 6 VOID (450). No se sabe si el cliente del v1 los acreditaba con
    `PATCH /api/bankroll {delta}`: lo confirma Jaime antes del ajuste del paso 3.
  - `BankrollSettings.totalBankroll` = **25 CLP** (actualizado 2026-12-02 17:28 UTC, con el último registro).
- **Paso 2 (código, sin deploy):** `transitionTicket` en `lib/bankroll-db.ts` cambia el estado del ticket solo si sigue en
  el estado leído y aplica la diferencia al bankroll en la **misma sentencia SQL** (CTE; Neon HTTP no admite
  transacciones). WON vale `payoutCLP`, VOID devuelve el stake, LOST 0; una corrección (WON → LOST) resta lo acreditado.
  Tickets con `stakeCLP` 0 nunca se debitaron y no mueven el bankroll. Lo usan `settlePendingTickets` y
  `syncOutcomesFromHistory`: una segunda liquidación del mismo ticket no hace nada.
- **Test de doble liquidación:** `scripts/verify-settlement-credit.ts`. Escribe, así que se niega a correr contra el host
  de `.env` / `.env.local` (comprobado). Corre contra una rama de Neon que crea Jaime, con la URL en `.env.branch.local`
  (ignorado por git). **Pasó el 2026-12-02** contra la rama `f8-test` (expira sola en 24 h): doble liquidación
  por los dos caminos, WON → LOST, LOST → VOID y stake 0.
- **Paso 2 desplegado:** PR #12 fusionado (`e34c8f5`), CI y e2e en verde, deploy de producción completo.
- **Paso 3, ajuste único (aprobado por Jaime en el chat):** 2026-12-03 00:10 UTC, `totalBankroll` 25 → **9.623 CLP**, con
  `setBankrollTotal` después del deploy. 9.623 es el saldo disponible que Jaime leyó en su cuenta de la casa; las 3
  apuestas pendientes (5.475 CLP de stake) ya estaban descontadas y se acreditan solas al liquidarse. El v1 no acreditaba
  solo (Jaime sumaba los pagos a mano en `bankroll-header.tsx`), así que las 364 ganadas anteriores al corte no se
  reconstruyen: el ajuste a saldo real las reemplaza. Este ajuste no queda en una tabla: la de movimientos llega en el paso 4.
- **Paso 4 (código):** tabla `BankrollMovement` (tipo, monto con signo, motivo, saldo resultante, fecha), migración aditiva
  `20261203120000_bankroll_movement`. `recordBankrollMovement` mueve el saldo y escribe la fila en una sola sentencia;
  rechaza lo que deje el bankroll bajo 0. `PUT /api/bankroll` recibe `{ kind: DEPOSIT | WITHDRAWAL | CORRECTION,
  amountCLP, reason }` validado con zod, con la cookie del passcode de F3 o el bearer. `PATCH` pierde `set` y `adjust`
  y su `patch` ignora `totalBankroll`: el saldo ya no cambia sin registro. Probado en la rama `f8-test-2` (la primera
  expiró): depósito, retiro bajo 0 rechazado, corrección negativa, una fila por movimiento aplicado.
- **Migración en producción (aprobada por Jaime):** 2026-12-03, `20261203120000_bankroll_movement` aplicada en Neon antes del
  merge del código.
- **Paso 4 desplegado:** PR #13 fusionado (`71a3b24`), CI y e2e en verde. Prueba en producción sin escrituras: `PUT` y
  `PATCH set` sin credenciales → 401; `GET` → 9.623 CLP. Falta una pantalla para registrar movimientos: hoy es solo la API.

### 2026-12-03 — F8 cerrada
- **Qué cambió:** el bankroll es el saldo real. Liquidar acredita el pago una vez por ticket (`transitionTicket`, PR #12);
  los movimientos manuales quedan en `BankrollMovement` con motivo (`PUT /api/bankroll`, PR #13); `PATCH` ya no puede
  fijar ni sumar al saldo sin registro.
- **Cuadre (paso 5):** app **9.623 CLP** = casa de apuestas **9.623 CLP** (Jaime, 2026-12-03), sin apuestas pendientes.
  Secuencia: 25 → 9.623 (ajuste del paso 3, 00:10 UTC) → 281 (Jaime, a mano, antes del cron: su saldo de 9.623 ya
  incluía los pagos de dos ganadas del 2-dic) → 9.623 (el cron acreditó 8.650 + 692 a las 08:21 UTC). El cambio a 281
  pasó por una vía sin registro que el PR #13 cerró; desde ahora cada cambio manual es un `BankrollMovement`.
- **ROI y drawdown recalculados** (mismo código que `/stats` y `/salud`, al 2026-12-03):

  | | Liquidadas | Ganadas | Stake (CLP) | Neto (CLP) | ROI |
  |---|---|---|---|---|---|
  | Historial completo | 550 | 367 (66,7 %) | 76.273 | −871 | **−1,14 %** |
  | Desde el corte v2 | 5 | 3 | 12.475 | +2.117 | +17,0 % (n = 5, ruido) |

  Drawdown máximo **81,1 %** (10.042 CLP) sobre el bankroll actual. Profit factor 0,97, p-valor 0,84; readiness: no
  listo para capital real (1 criterio de los exigidos). CLV: 16 comparables, 6 la superan (se mide bien en F9).
- **Pendientes:**
  - Pantalla para registrar depósitos, retiros y correcciones (hoy solo la API, con la cookie del passcode).
  - Borrar la rama de Neon `f8-test-2` (se borra sola en 1 día) y `.env.branch.local`.
  - F9 parte con stake mínimo: con ROI −1,14 % y p = 0,84 no hay ventaja demostrada todavía.

### 2026-12-03 — F9 en curso: diagnóstico del CLV y criterios (pasos 1, 3 y 4)
- **Rama:** `f9-edge-gate` desde `main` (F8 fusionada, `e4a4d0d`).
- **Por qué solo 134 de 416 cierres caen en la ventana** (solo lectura: código, workflows y `gh run list`):
  1. Los 416 son anteriores al cron: los escribía `snapshotClosingOdds` desde `fetchMatchesWithOdds`
     (`lib/api-football.ts`), solo cuando alguien abría Inicio y con cuotas de caché, unos 14 min después del pick y
     ~6 h antes del kickoff (medianas de F5).
  2. El cron de F7 (`closing-odds.yml`, `*/30 * * * *`, ventana de 40 min) está activo, pero **GitHub casi no lo
     dispara**: 6 corridas programadas del 29-11 al 03-12, frente a ~200 esperadas. Con una corrida cada ~15 h, casi
     ningún partido cae en sus 40 min. Las corridas pasan en verde (la última: `fixtures 0`).
  3. El camino de Inicio sigue escribiendo el cierre hasta el kickoff con cuotas de hasta 60 min de caché, así que
     puede pisar una captura del cron. Se deja: la ventana de validez ([−3 h, +30 min]) ya filtra lo viejo.
- **Cuota de la captura:** una llamada `/odds` (1 página) por partido con pick PENDIENTE en los próximos 40 min.
  Con corridas cada 30 min, cada partido se consulta 1 o 2 veces: ≈ 2 × picks pendientes por día ≈ **10–20
  consultas/día** (máx. 48 corridas/día con 0 partidos no gastan nada), frente a un plan de 7.500.
- **Empates:** no cuentan (ni acierto ni fallo). Ya era así desde F7 (`378c71c`): `computeClvRate` los cuenta en
  `pushes` y los deja fuera de `compared`; `verify-pro-metrics` lo comprueba. El plan decía lo contrario: corregido.
- **Medición:** `scripts/analyze-calibration.ts` (solo lectura) suma el **CLV medio** (cuota tomada / cierre − 1)
  sobre las muestras que acepta `/salud` (`isValidClvSample`), y aplica `--from` también al CLV. Es el mismo script
  para la línea base y para cada medición posterior.

#### Criterios de F9 (fijados el 2026-12-03, antes de medir; no se cambian sin entrada en la Bitácora y acuerdo de Jaime)
- **Unidad:** selecciones (`Prediction`) WON o LOST; los VOID no cuentan.
- **Fuera de muestra:** kickoff **≥ 2026-12-04 00:00 UTC**. Se mide con
  `npx tsx scripts/analyze-calibration.ts --from=2026-12-04`. La línea base es la misma corrida con `--from=2026-09-07`
  (régimen actual, `MODEL_PROB_CEILING` 0,92), tomada antes del corte.
- **Go** (las tres a la vez, con **n ≥ 100** selecciones fuera de muestra y **≥ 100 muestras de CLV válidas**):
  1. CLV medio **> 0**.
  2. Brier global **menor** que el de la línea base.
  3. Calibración: en cada mercado con n ≥ 30 (`MIN_SAMPLE`), |sesgo| ≤ 3 pp; al menos un mercado con n ≥ 30.
  Con menos de 100 en cualquiera de los dos conteos, el resultado es **no decidido**, nunca go.
- **Parada (kill switch):** desde que haya 100 selecciones y 100 muestras de CLV fuera de muestra, si el CLV medio es
  **≤ 0** o el Brier es **mayor** que el de la línea base, se detiene el stake real y se revisa el modelo (F10). Se
  evalúa con el mismo comando al cruzar 100 y luego una vez por semana.

#### Línea base congelada (paso 2) — 2026-12-03, código `dd90183`
`npx tsx scripts/analyze-calibration.ts --from=2026-09-07` (solo lectura sobre Neon), 266 selecciones WON/LOST:

| | n | p modelo | implícita | acierto | sesgo pp | Brier |
|---|---|---|---|---|---|---|
| **Total** | 266 | 89,4 | 66,2 | 63,5 | +25,9 | **0,2991** |
| over_2_5 | 62 | 89,6 | 65,2 | 64,5 | +25,1 | 0,2896 |
| ht_over_0_5 | 40 | 90,0 | 69,3 | 75,0 | +15,0 | 0,2188 |
| over_1_5 | 38 | 90,1 | 66,2 | 68,4 | +21,7 | 0,2580 |
| 1x | 33 | 90,4 | 67,5 | 57,6 | +32,8 | 0,3532 |
| resto (12 mercados, n < 30) | 93 | | | | | |

- **CLV antes del arreglo:** 117 cierres desde el 07-09, 44 en la ventana, **100 % iguales a la cuota tomada**; 11 muestras
  válidas, todas empates: **CLV medio 0,00 %, 0 comparables**. Hoy no hay medición real del CLV.
- Ningún mercado con n ≥ 30 está dentro de ±3 pp: el criterio de calibración no se cumple en la línea base.

#### Arreglo de la captura (paso 1) — aprobado por Jaime en el chat, 2026-12-03 (opción A)
- `closing-odds.yml`: cada corrida llama a la ruta 11 veces, una cada 30 min (~5 h), y al terminar lanza la
  siguiente con `workflow_dispatch` (`GITHUB_TOKEN`, `actions: write`). `concurrency` deja una sola cadena; el
  horario `17 */3 * * *` solo la reinicia si se corta. Ruta, ventana de 40 min y escritura en la BD sin cambios.
- **Escribe en Neon** (`Prediction.closingOdds`) desde que se fusiona en `main`. Cuota esperada: ≈ 10–20 consultas
  `/odds` por día. Para apagarla: `gh workflow disable closing-odds` (corta también la cadena).

### 2026-12-04 — F9 cerrada
- **Veredicto: no decidido.** Hay 0 selecciones y 0 muestras de CLV fuera de muestra (kickoff ≥ 2026-12-04); hacen
  falta 100 de cada una. Al ritmo histórico (~3 selecciones liquidadas por día) se llega a mediados de enero, siempre
  que la captura de 30 min esté activa.
- **Criterios** (escritos el 2026-12-03 en `dd90183`, antes de medir): ver "F9 en curso". Sin cambios.
- **Línea base:** Brier 0,2991, sesgo +25,9 pp, n 266 (`dd90183`, 2026-12-03).
- **CLV antes del arreglo:** 0 comparables (los 117 cierres desde el 07-09 son iguales a la cuota tomada).
  **Después:** todavía sin medir. La captura nueva corre desde que se fusiona el PR #15; la primera medición es la
  revisión semanal.
- **Kill switch (paso 4), decisión de Jaime:** a mano, sin código. Cada semana se corre
  `npx tsx scripts/analyze-calibration.ts --from=2026-12-04`; el conteo es acumulado desde el 04-12, no por semana.
  Con menos de 100 selecciones o 100 CLV válidos no aplica. Si da parada, se avisa a Jaime y se anota aquí, y Jaime
  deja de registrar apuestas reales hasta revisar el modelo (F10).
- **Control de riesgo (paso 5):** Jaime lo descarta. El stake sugerido sigue igual (`lib/stake-engine`: Kelly 25 %,
  tope 2 % por apuesta); sin tope de pérdida mensual ni stake mínimo fijado.
- **Readiness (paso 6), `/api/analytics/health` en producción, 2026-12-04:** **no listo**, 1 criterio cumplido
  (muestra: 550 tickets). ROI −1,14 %, profit factor 0,97, p 0,84, CLV 6 de 16 (73 empates), drawdown 103,5 %. No se ajustó.
- **Escrituras en Neon:** ninguna en F9. La captura de cierres (`Prediction.closingOdds`) que aprobó Jaime empieza
  al fusionar el PR #15.
- **API-Football:** 0 consultas nuevas en F9. Con la captura activa se esperan ≈ 10–20 `/odds` por día.
- **Pendientes:**
  - Fusionar el PR #15 y confirmar que la primera corrida lanza la siguiente (`gh run list -w closing-odds.yml`).
  - Revisión semanal del criterio desde el 2026-12-11.
  - `/salud` muestra el umbral de CLV como "55.00000000000001%" (formato de número, no cambia el criterio).

### 2026-12-04 — Ajuste post-F9: umbral de pick segura sin el castigo por liga del v1
- **Síntoma:** Inicio mostraba solo Bundesliga tres días seguidos.
- **Causa:** `resolveMinProbability` aplicaba `riskPenalty` y `minProbabilityBoost` por liga, salidos del tuner por ROI
  del v1 (`ModelWeightsConfig`, 2026-11-08, p cruda antes de F5). Todas las ligas salvo Bundesliga (ROI +6,5 %)
  quedaban en 0,95, sobre `MODEL_PROB_CEILING` (0,92): no podían dar pick segura nunca.
- **Cambio** (decisión de Jaime): el umbral es el base más el del mercado; se ignora el término de liga. El filtro
  honesto de F5 (+3 % de value sobre la p calibrada) sigue igual. `probabilityScale` por liga no se toca: la
  temperatura de F5 se ajustó sobre p que ya lo incluía.
- **Efecto (simulado en memoria, API-Football en vivo):** 05-12 de 3 a 9 picks (Premier 4, Championship 1, Ligue 2 1),
  06-12 de 0 a 2 (Serie A, Serie B), 04-12 sigue en 0.
- **Ojo con F9:** cambia qué picks se registran desde el 2026-12-04. La revisión semanal debe tenerlo en cuenta; si
  hace falta, separar por fecha de corte del cambio.
- **API-Football:** 4 corridas de lectura de fixtures y cuotas para el diagnóstico. **Neon:** solo lectura.

### 2026-12-04 — Umbral de pick segura: 85 % → 90 %
- **Decisión de Jaime**, tras quitar el castigo por liga (PR #16).
- **Cambio:** una sola constante, `PRESET_SAFE_MIN_PROBABILITY` (`config/builder-modes.ts`), sustituye los cinco 0,85
  sueltos: `GET` y `POST /api/predict`, preset `daily-safe`, modo `SINGLE_SAFE` y fallback de `buildMatchPredictions`.
  El subtítulo del preset lee la constante. Los amistosos (piso 0,85) quedan en 0,90 por el `Math.max`.
- **Ojo:** se compara con la p cruda, topada en `MODEL_PROB_CEILING` (0,92): solo entra la franja 0,90–0,92. El filtro
  de value de F5 no cambia. Para F9, es otro corte en la misma fecha que el PR #16.

### 2026-12-05 — Picks no registradas cuentan para la estadística del modelo
- **Decisión de Jaime:** toda pick segura que el modelo recomienda entra en la muestra, la registre o no.
- **Cómo, sin migración:** `Prediction.ticketId` ya era opcional. Una pick no registrada es una `Prediction` con
  `ticketId NULL` (calibrada, cuota del momento).
  - **Alta:** `recordShadowPicks` (`lib/bet-db.ts`), llamada por `GET /api/predict` con `safeOnly` en cada cálculo nuevo
    (no al servir caché). Una fila por fixture + mercado, solo antes del kickoff. Un fallo se registra en el log y no
    rompe la respuesta.
  - **Registro posterior:** si Jaime registra esa pick, la fila sin ticket pasa a ser la pata del ticket (sin doble conteo).
  - **Liquidación:** `settlePendingTickets` liquida también las filas sin ticket, como grupos de una pata, sin tocar
    tickets ni bankroll. Se anulan solo por la antigüedad del partido.
- **Qué lo ve:** `/salud` y `scripts/analyze-calibration.ts` (leen todas las `Prediction` liquidadas). Bankroll, historial
  y ROI de tickets siguen solo con apuestas reales.
- **Ojo con F9:** la muestra crece más rápido, pero mezcla picks registradas y no registradas. Desde el 2026-12-05 se
  puede separar con `ticketId IS NULL`. La captura de cierre también las cubre: más consultas `/odds` por día.
- **Neon:** escrituras nuevas en producción (filas `Prediction`), aprobadas por Jaime al pedir la función. Antes del
  cambio había 0 filas sin ticket de 749. Revertir: `DELETE FROM "Prediction" WHERE "ticketId" IS NULL`.

### 2026-12-05 — El pick del día solo compite entre partidos por jugar
- **Síntoma:** el pick del día cambió dos veces en el día, y en la tarde apuntó a partidos ya jugados.
- **Causa:** `/api/predict` no filtraba por hora de inicio (el único filtro estaba en la búsqueda semanal de monopolio).
  Al caducar la caché de hoy (30 min), el recálculo volvía a rankear todo el día, jugados incluidos.
- **Decisión de Jaime:** el pick del día es el mejor del modelo **entre los partidos que quedan por jugar**, con los
  datos del momento. Puede cambiar durante el día si cambian las cuotas o el pool; no se congela.
- **Cambio:** `hasNotKickedOff` (`lib/match-status.ts`, reutiliza `isKickoffDueForSettlement`). `GET` y `POST
  /api/predict` descartan los partidos iniciados antes de enriquecer (salvo consulta de un partido concreto), y la
  respuesta en caché también los quita al servirse. El criterio de ranking no cambia (probabilidad calibrada, luego edge).
- **Prueba:** `verify-upcoming-picks` (7 casos), en `npm run verify`.

### 2026-12-22 — F10 en curso: núcleo del modelo (hipótesis y criterio, escritos antes de medir)
- **Rama:** `f10-model-core`. Muestra de F9 desde el 2026-12-04: 35 liquidadas, acierto 51,4 % contra 60,1 % de la
  implícita, CLV medio −0,95 % (35 válidas). Sigue en **no decidido** (faltan 100), pero apunta en contra.
- **Datos (solo lectura sobre la caché de Neon):** 2.049 partidos de ligas permitidas con resultado y tablero de cuotas
  anterior al kickoff (mediana 9,8 h antes), y unos 49.000 partidos terminados desde agosto para estimar fuerzas.
  **Se usan todos los partidos y no solo las picks liquidadas** (cambia la regla de F10): medir solo picks arrastra el
  sesgo de selección y da 301 casos.
- **Hipótesis, en orden:**
  1. `estimateExpectedGoals` infla la λ local: divide los goles encajados por la media del lado equivocado y suma
     `homeAdvantage` a unas medias que ya separan local y visita.
  2. Fuerzas de ataque y defensa ajustadas por rival, con decaimiento y encogidas, ganan a la media de los últimos 5.
  3. Mezclar con el mercado sin margen (logit p = mercado + w·(modelo − mercado)) gana a los dos por separado.
- **Criterio:** se ajusta con kickoff < 2026-11-01 y se evalúa una vez con kickoff ≥ 2026-11-01. Un candidato entra si
  su log-loss pareado contra el motor actual baja y el IC 95 % (bootstrap por partido) excluye 0, con |sesgo| ≤ 3 pp por
  mercado. Entre empatados, el más simple. El rival a batir es **Pinnacle sin margen**: si la mezcla no le gana con el
  IC fuera de 0, el modelo **no tiene ventaja demostrada** y se escribe así.

#### Resultado (2026-12-22)
- **Hipótesis 1, confirmada.** El motor daba λ media 2,14 / 1,09 contra 1,58 / 1,28 goles reales.
- **Log-loss medio de 9 mercados** (1X2, doble oportunidad, goles, ambos marcan). Ajuste: 1.493 partidos; reservado: 538.

  | | Ajuste | Reservado | Peor sesgo (reservado) |
  |---|---|---|---|
  | Pinnacle sin margen | 0,598 | 0,595 | −3,0 pp (empate) |
  | **Motor nuevo, con cuotas** | **0,597** | **0,595** | −3,0 pp (empate) |
  | **Motor nuevo, sin cuotas** | 0,631 | **0,619** | +2,2 pp (visita) |
  | Motor anterior (calibrado) | — | 0,651 | −18,7 pp (más de 1,5) |

  Pareado contra el motor anterior en el tramo reservado: con cuotas −0,056 (IC 95 % −0,067 a −0,045); Brier −0,026
  (−0,030 a −0,021). El motor anterior se midió con los pesos por defecto, no con los de Neon.
- **Hipótesis 2:** las fuerzas por rival (0,617 en ajuste) ganan al motor anterior, pero casi empatan con el simple
  encogido (0,621) y exigen cargar miles de partidos por petición. **Descartada** por el criterio de "el más simple".
- **Hipótesis 3, rechazada:** el mejor peso del modelo propio es **w = 0**; cualquier otro empeora a Pinnacle.
  **El modelo no tiene ventaja demostrada sobre el mercado.**
- **Qué cambia en código:**
  - `odds.fair` (`lib/odds-mapper.ts`): probabilidad sin margen de Pinnacle; donde no publica, la de la casa mostrada.
    Viene en la misma respuesta `/odds`: **0 consultas nuevas**.
  - `lib/poisson.ts`: con cuotas, λ y probabilidades salen de `odds.fair`; el contexto queda solo como aviso. Sin
    cuotas, fuerzas con el normalizador correcto y encogidas (prior de 10 partidos), sin el recorte de λ por cansancio
    (empeoraba el ajuste: 0,6327 contra 0,6306).
  - Fuera de la probabilidad: temperaturas de F5, techo de 0,92, factores Brier, `probabilityScale` y `tuning-config`.
    Todos corregían la λ inflada. `rawProbability` desaparece: hay una sola escala.
- **Dos cuotas mal leídas, corregidas:** "Empate no apuesta" mostraba la de **Ganador del 1.er tiempo** (id 13 en vez de
  2; ejemplo real: 2,40 en vez de 1,40), y "Marca un equipo" buscaba en Par/Impar y nunca tenía cuota. Las `Prediction`
  `dnb_*` ya guardadas tienen la cuota equivocada (no se tocan).
- **Regla de pick segura (decisión de Jaime):** value ≥ 3 % contra el precio sin margen, **sin piso de 90 %** (con cuota
  ≤ 1,85, una probabilidad real nunca llega). El ±1 pp de TimesFM sobre el umbral sale. La misma regla rige las
  combinadas de `/api/parlay`. Simulado con la cadena en vivo completa: **32 picks en 2.031 partidos** (agosto a
  diciembre), no las 15 que se le dijeron a Jaime al decidir: aquel conteo cubría 9 mercados, y aquí entran además
  "Marca un equipo", "Empate no apuesta" y Menos de 4,5. La muestra no alcanza para medir su ganancia.
- **Mercados que dan pick, medidos aparte:** "Marca un equipo", más de 0,5, menos de 4,5 y "Empate no apuesta" quedan
  dentro de ±3 pp en el tramo reservado. **Primer tiempo queda fuera de las picks** (−3,3 y −3,5 pp; el 1X2 del primer
  tiempo no se midió).
- **Sin value contra la propia casa:** sin 1X2 de Pinnacle no hay pick en doble oportunidad ni "Empate no apuesta"; una
  doble oportunidad sintética (la casa no la publica) tampoco cuenta.
- **Límites de la medición:** el motor sin cuotas se puntuó más de una vez en el tramo reservado (al probar forma y
  cansancio); la decisión sobre el cansancio salió del tramo de ajuste. Pinnacle se eligió por referencia, no por ganar:
  empata con Bet365 (0,5978 y 0,5980 en ajuste; 0,5946 y 0,5939 en el reservado).
- **Amistosos:** conservan el piso de 85 % (`resolveContextMinProbability`), así que ya no pueden dar pick. Se deja así.
- **Ojo con F9:** corte de versión en la fecha del despliegue; medir desde ahí con `--from`. Con unas 7 picks al mes,
  las 100 de F9 tardan más de un año. Los criterios de F9 no se tocan.
- **Pista sin probar:** la mejor cuota entre todas las casas (1,40–1,85, value ≥ 1 %) rindió +12,3 % en ajuste (IC 2,3 a
  21,9) y +6,0 % en el reservado (IC −9,0 a 20,8). No es evidencia suficiente; exigiría apostar en varias casas.
- **Pendiente:** `loadFinishedFromApiCache` lee 120 filas de caché sin orden y une equipos por nombre parcial. Ya no
  afecta a las picks, solo a los avisos y a los partidos sin cuotas.
- **Neon y API-Football:** solo lectura de Neon; 0 consultas a API-Football.

### 2026-12-22 — Inicio ofrece cinco días
- **Pedido de Jaime:** hoy, mañana y tres días más (antes, cuatro en total). Solo cambia `dateOptions` en `app/page.tsx`.
- **Costo:** un día se calcula solo al abrirlo; el quinto gasta cuota de API-Football como cualquier otro.
