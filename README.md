# Finanzas personales

PWA de finanzas personales en español (Argentina), mobile-first, en un solo `index.html`, con Supabase para guardar los datos. Montos en pesos argentinos con formato `$ 1.234,56`.

Repo privado y app de un solo usuario: los datos viven en tu proyecto de Supabase, protegidos por login y Row Level Security. Nada de tus movimientos se guarda en este repo.

## Qué hace (MVP)

**1. Gastos e ingresos**
- Carga en 3 toques: `+` → monto → tocar categoría (se guarda sola). "Más opciones" para fecha, medio de pago y nota.
- Categorías editables con colores (gastos e ingresos por separado).
- Ingresos fijos y variables.
- Gastos/ingresos fijos (alquiler, SUBE, celular, servicios, sueldo) que se cargan solos cada mes el día elegido, sin duplicarse.
- Editar, borrar (con deshacer), buscar y filtrar por mes, categoría y tipo.

**2. Importar resúmenes de Mercado Pago**
- CSV (reporte "Resumen de cuenta"/"account statement"), PDF o texto pegado.
- Pantalla de revisión: totales, cambiar categoría, invertir ingreso/gasto, descartar.
- Detección de duplicados (los ya importados vienen destildados).
- Aprende categorías: si asignás "Carrefour" a Supermercado, la próxima vez se categoriza sola (ver Más → Reglas aprendidas).

**3. Presupuestos automáticos**
- Promedio de ingresos y gastos por categoría de los últimos 3 a 6 meses con datos.
- Propuesta mensual por categoría ajustada a lo que ganás (deja al menos 10% para ahorro), editable.
- Barras de progreso con alerta al 80% y al 100%.
- Cuánto podés gastar por día el resto del mes.

**5. Dashboard**
- Ingresos, gastos, balance y % de ahorro del mes.
- Gráfico de gastos por categoría y evolución de los últimos 6 meses.
- Comparación con el mes anterior y categorías donde más gastás.

**También:** instalable en el celular, funciona sin conexión (guarda en el teléfono y sincroniza al volver), modo oscuro automático o manual.

## Puesta en marcha

### 1. Supabase (una sola vez)
1. Creá un proyecto gratis en [supabase.com](https://supabase.com).
2. SQL Editor → New query → pegá el contenido de [`supabase/schema.sql`](supabase/schema.sql) → Run.
3. Project Settings → API: copiá **Project URL** y **anon public key**.
4. Authentication → URL Configuration: poné como Site URL la dirección donde publiques la app.

### 2. Publicar (repo privado → Netlify gratis)
1. Entrá a [app.netlify.com](https://app.netlify.com) con tu cuenta de GitHub.
2. Add new site → Import an existing project → GitHub → elegí `Finanzas`.
3. Build command: vacío. Publish directory: `.` → Deploy.
4. Cada push a `main` se publica solo.

### 3. Primer uso
1. Abrí la URL de Netlify en el celular, pegá la Project URL y la anon key.
2. Tocá "Crear mi cuenta" con tu email y una contraseña (confirmá el email si Supabase lo pide).
3. **Importante:** después, en Supabase → Authentication → Sign In / Providers, desactivá "Allow new users to sign up" para que nadie más pueda registrarse.
4. En el menú del navegador: "Instalar app" / "Agregar a pantalla principal".

## Estructura

```
index.html            la app completa (HTML + CSS + JS)
sw.js                 service worker (offline)
manifest.webmanifest  datos para instalarla
icons/                íconos
supabase/schema.sql   tablas y políticas de seguridad
```

## Próximas etapas
- 4: Metas de ahorro con aportes y sugerencia mensual.
- 6: Deudas y cuotas de tarjeta, recordatorios de vencimientos, exportar CSV y backup, ocultar montos con un toque.
