<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Icono de Codex Usage Desktop">
</p>

<h1 align="center">Codex Usage Desktop — Seguimiento de cuotas y uso de OpenAI Codex</h1>

<h3 align="center">Consulta cuánta cuota de Codex te queda y cuándo se reinicia</h3>

<p align="center">
  Consulta los límites de 5 horas y semanales desde la barra de menús de macOS, la bandeja del sistema de Windows o el <strong>borde de pantalla</strong>.
</p>

<p align="center">
  <strong>Descubre cuánta cuota de tu suscripción a Codex consume cada modelo, proyecto y sesión.</strong>
  Controla el uso de tokens y los costes estimados, compara las cuotas restantes de tus cuentas guardadas y cambia de cuenta con un clic.
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Descargar para Windows x64"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Descargar para Mac (Apple Silicon)"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Descargar para Mac (Intel)"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="Última versión"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="Descargas totales de las versiones de GitHub"></a>
</p>

<p align="center"><strong>No necesitas una clave de API.</strong> Los registros de sesión se quedan en tu dispositivo.</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">Dale una estrella al proyecto en GitHub</a></strong> para apoyar su desarrollo.
</p>

<p align="center">
  <a href="#install">Guía de instalación</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">Proponer funciones y compartir comentarios</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Consulta tu cuota de Codex y las horas de reinicio

El panel de la barra de menús o de la bandeja del sistema comparte los ajustes de visualización con el del borde de pantalla. Ambos muestran el **porcentaje restante y la hora de reinicio de las cuotas de 5 horas, semanales o mensuales**, además de los tokens usados hoy y su coste estimado. Desde cualquiera de los dos puedes abrir la ventana principal o salir de la aplicación. Para consultar las cuotas en tiempo real se usa tu sesión local de Codex.

En macOS y Windows, activa **Borde de pantalla** en **Ajustes → Borde de pantalla**. Acerca el puntero al indicador del borde para ver el panel de cuotas. El panel se repliega al alejar el puntero.

Haz clic con el botón derecho en **el icono de la barra de menús de macOS o de la bandeja del sistema de Windows** para abrir el panel. En macOS puedes mostrar el resumen de cuotas en la barra de menús y personalizar su contenido y las unidades de la cuenta atrás. En Windows, pasa el puntero por el icono de la bandeja para ver el resumen.

![Consulta de cuotas y horas de reinicio de Codex al pasar el puntero por el borde de la pantalla o hacer clic derecho en la barra de menús de macOS](docs/screen-edge-menu-bar.webp)

*La animación muestra la interfaz de macOS con datos de ejemplo de cuentas y uso.*

### Cómo se reinicia la cuota

El panel de cuotas también muestra los siguientes datos.

- Último anuncio oficial de reinicio de tokens
- Reinicios recientes
- Historial de anuncios de reinicio de los últimos 30 días
- Variaciones diarias de la cuota restante observadas en los registros de sesión
- Créditos de reinicio disponibles, fechas de caducidad y previsiones de reinicio de cuota

![Panel con las cuotas restantes de 5 horas y semanal, el último reinicio, los créditos disponibles y el estado de la previsión](docs/dashboard.jpg)

## Consulta el uso de la cuota de tu suscripción a Codex por modelo, proyecto y sesión

Si tu cuota semanal baja más rápido de lo previsto, comprueba qué parte de las **cuotas de 5 horas y semanal** ha usado cada modelo, proyecto o sesión. El uso se expresa como porcentaje de la cuota correspondiente.

![Detalle de los porcentajes de cuota de 5 horas y semanal usados por un modelo, un proyecto en un día y una sesión](docs/quota-usage-demo.webp)

- En **Modelo**, compara la cuota total usada en el período seleccionado y la cuota por millón de tokens.
- En **Proyecto**, abre un proyecto y despliega un día para ver cuánta cuota usó ese día. Desde ahí puedes abrir sus sesiones.
- En **Sesiones**, abre una entrada. En la parte superior verás la cuota que consumió la tarea y la variación observada en la cuota restante.

El consumo de cuota se estima a partir de las lecturas de los registros locales de sesión. Las estimaciones por modelo se basan en sesiones con un solo modelo. Las sesiones simultáneas pueden afectar a la atribución. La demostración usa datos de ejemplo.

## Controla los tokens de Codex y los costes estimados

El panel muestra el total de tokens, los de entrada, salida y caché, la tasa de aciertos de caché, los costes estimados y el uso medio diario. Elige un período personalizado para comparar tendencias diarias y mensuales.

Elige una vista para desglosar el uso.

- Proyecto
- Modelo
- Día
- Mes
- Sesión

El coste en dólares estadounidenses se estima a partir de los precios de los modelos y del número de tokens.

### Compara proyectos

- Compara en paralelo la evolución diaria de los tokens y los costes estimados de cada proyecto.
- Consulta la entrada sin caché, la entrada en caché, la salida y la tasa de aciertos de caché. Las barras permiten comparar el total de tokens y el coste estimado de cada proyecto.
- Ordena por nombre de proyecto, actividad reciente, tokens (totales, de entrada, en caché o de salida) o coste estimado, en orden ascendente o descendente.
- Identifica los proyectos de Codex por su nombre e insignia sin perder de vista la ruta de la carpeta.
- Haz clic en un proyecto para ver un análisis detallado y buscar sesiones agrupadas por día. Consulta las cuotas de 5 horas y semanal usadas cada día y abre una sesión para examinar su actividad.

![Panel de proyectos con tendencias diarias, distribución de tokens y costes estimados](docs/project-usage-detail.webp)

### Examina cada sesión de Codex

Descubre qué sesiones explican las cifras de los gráficos.

Busca por título, proyecto o modelo y abre cualquier sesión para examinar su actividad.

![Lista de sesiones con uso de tokens, costes estimados y consumo de cuota](docs/session-detail-list.jpg)

Si tus registros locales contienen los datos, las vistas de sesión pueden mostrar lo siguiente.

- Uso de tokens y coste estimado
- Consumo estimado de las cuotas de 5 horas y semanal
- Variaciones de la cuota restante

Así puedes ver **qué hizo Codex** y **cuántos recursos consumió ese trabajo**.

![Cronología de una sesión con comandos, actividad de herramientas y enlaces al JSONL sin procesar](docs/session-detail.jpg)

Para consultar el uso de créditos de pago, activa **Mostrar créditos descontados por sesión** en Ajustes. Esta opción está desactivada por defecto. La vista Sesiones, la lista de sesiones del proyecto y los detalles de cada sesión mostrarán **Cargos al saldo · total de la sesión** junto al coste estimado.

Los cargos incluyen toda la sesión, incluso los días fuera del período seleccionado. Se contabilizan por separado del coste estimado en USD según los tokens y pueden incluir créditos promocionales y ajustes del saldo. Los importes negativos pueden reflejar reembolsos o ajustes. Los datos pueden tardar en llegar o estar incompletos. El símbolo `—` indica que se desconoce el valor. Los datos en caché llevan una etiqueta. Pulsa **Actualizar créditos de sesión** para solicitar una actualización.

## Compara cuentas de Codex y cambia de cuenta

![Demostración en inglés de la comparación de cuotas restantes y horas de reinicio entre cuentas guardadas y del cambio de cuenta con un clic](docs/account-switching-demo.gif)

¿Usas varias cuentas de Codex? Comprueba a cuáles les queda cuota y cuándo se reinician sus límites para elegir la cuenta de tu próxima sesión.

- Guarda varias cuentas y compara sus cuotas restantes, horas de reinicio y estado de suscripción.
- Mantén las cuotas al día con la actualización en segundo plano, sin tener que iniciar sesión en cada cuenta.
- Cambia a una cuenta guardada con un clic sin identificarte de nuevo cada vez.

Tras el cambio, reinicia el cliente de Codex correspondiente para cargar la cuenta nueva. Consulta los [detalles del cambio de cuenta](docs/codex-accounts.md) para conocer los requisitos y las versiones compatibles.

*Las identidades, las fechas de suscripción y los datos de uso de la demostración son ficticios.*

## Instalación y primeros pasos

<a name="install"></a>

### Windows 10/11 x64

[Descarga el último instalador de Windows](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe), ábrelo y sigue las instrucciones. El instalador NSIS instala la aplicación para el usuario actual sin requerir una instalación para todo el sistema.

> [!WARNING]
> El instalador de Windows aún no tiene firma Authenticode. Microsoft Defender SmartScreen podría mostrar un aviso de aplicación desconocida. Antes de continuar, verifica que el archivo proceda de una versión publicada en este repositorio de GitHub.

La aplicación busca primero las sesiones en `%USERPROFILE%\.codex`. Si no encuentra sesiones JSONL, comprueba automáticamente la distribución predeterminada de WSL y usa sus datos de `$HOME/.codex` y su CLI de Codex. Las sesiones nativas y las de WSL se mantienen separadas para evitar el doble recuento.

### macOS

Elige la versión para tu Mac.

| Mac | Descarga |
| --- | --- |
| Apple Silicon (M1, M2, M3, M4 y posteriores) | [Descargar el último DMG ARM64](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel | [Descargar el último DMG x64](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg) |

Abre el DMG y mueve **Codex Usage Desktop** a Aplicaciones. También puedes consultar [la última versión y sus notas](https://github.com/itvincent-git/codex-usage-desktop/releases/latest).

> [!NOTE]
> La aplicación respeta Gatekeeper. Si macOS bloquea la primera apertura, ve a **Ajustes del Sistema → Privacidad y seguridad** y permite que se abra.

### Homebrew

Añade este repositorio como fuente de Homebrew e instala el cask.

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Para actualizar la aplicación, ejecuta estos comandos.

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Cada versión actualiza el número de versión del cask, la URL de descarga y las sumas de comprobación para Apple Silicon e Intel. La actualización general con `brew upgrade` también incluye este cask. Las instalaciones de Homebrew registradas como `latest` pasan a una versión numerada al actualizarse, sin necesidad de reinstalar.

### Instalación desde la terminal

El instalador detecta si usas Apple Silicon o Intel, descarga el DMG correspondiente y copia la aplicación en `/Applications`.

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

El script no desactiva ni elude Gatekeeper.

### Primeros pasos

1. Usa la CLI de Codex con normalidad para generar registros de sesión en `~/.codex` (o en `%USERPROFILE%\.codex` en Windows).
2. Abre Codex Usage Desktop. La aplicación analiza los registros locales y crea un índice SQLite local.
3. Activa **Ajustes → Borde de pantalla** o explora tu uso en las vistas Modelo, Proyecto, Por día, Por mes o Sesiones.

No necesitas configurar servidores de análisis ni bases de datos. Para consultar los límites en tiempo real necesitas una sesión autenticada en la CLI local de Codex. Si hace falta, ejecuta `codex login` y actualiza el panel.

## Más funciones

### Para el uso diario

- Aplicación nativa para macOS y Windows
- Apertura al iniciar sesión
- Búsqueda automática de actualizaciones
- Interfaz en español, francés, inglés, chino simplificado, chino tradicional, japonés, coreano y alemán
- Detección de sesiones de Codex en WSL en Windows
- Temas claro y oscuro

### Exporta tus datos de uso

Exporta el uso del período seleccionado en el panel en formato **Excel (`.xlsx`)** o **Markdown (`.md`)** para compartirlo o analizarlo con otras herramientas.

## Privacidad por defecto

Tus sesiones de Codex pueden incluir instrucciones, código, comandos e información confidencial sobre tus proyectos.

Codex Usage Desktop conserva esos datos en tu equipo.

- La aplicación **lee los registros de sesión localmente** y **nunca los sube a Internet**.
- No necesitas una clave de API de OpenAI ni de LiteLLM.
- No necesitas una cuenta de Codex Usage Desktop.
- Las estadísticas agregadas se guardan en una base de datos SQLite local.
- El proyecto es **gratuito y de código abierto**.

Tú mantienes el control de tus datos de Codex. Consulta [Privacidad y acceso a la red](#privacidad-y-acceso-a-la-red) para conocer los detalles de las consultas de límites en tiempo real y otras solicitudes de red.

## Privacidad y acceso a la red

La aplicación protege el contenido confidencial de tus sesiones de Codex manteniéndolo en tu dispositivo.

- La aplicación lee los registros de `~/.codex` de forma local, sin subirlos, compartirlos ni modificarlos.
- La gestión de cuentas guarda las credenciales privadas en texto plano en tu equipo. El cambio manual de cuenta y la actualización de credenciales pueden modificar el archivo de autenticación del entorno de Codex seleccionado. Los registros de sesión y `config.toml` permanecen intactos.
- No necesitas introducir ni guardar en la aplicación ninguna clave de API de OpenAI o LiteLLM.
- Los datos de uso agregados se guardan en una caché SQLite en la carpeta de datos que el sistema operativo asigna a la aplicación.
- Los límites en tiempo real se consultan directamente en ChatGPT mediante tu autenticación local de Codex, sin enviar registros de sesión.
- Las consultas opcionales de créditos por sesión requieren iniciar sesión en ChatGPT. La aplicación usa tu autenticación local de Codex para enviar los ID de sesión directamente a ChatGPT. Guarda los resultados en la caché local de cada cuenta sin enviar el contenido de las sesiones.
- Al abrir la configuración o cuando toca mostrar un recordatorio, la aplicación consulta con GitHub CLI (gh) si ya le diste una estrella al repositorio. Solo al pulsar «Dar una estrella en GitHub» se añade una estrella con la cuenta activa de gh. No se envían datos de sesión a GitHub.
- La aplicación también usa la red para obtener fuentes tipográficas públicas, precios de modelos y previsiones de cuota, y para buscar actualizaciones. Guarda los precios en la caché local. Estas solicitudes no incluyen registros de sesión ni estadísticas de uso.

## Compatibilidad y limitaciones actuales

- Hay paquetes para macOS en Apple Silicon e Intel y para Windows 10/11 x64. Por ahora no se ofrecen paquetes para Linux.
- En Windows, si no hay sesiones nativas, solo se consulta la distribución predeterminada de WSL. No se combinan varias distribuciones.
- El uso y los costes se calculan a partir de los registros locales de Codex. Los costes son estimaciones basadas en los precios disponibles.
- El coste estimado de los modelos desconocidos es cero por defecto.
- Los detalles de cada sesión dependen de los datos que contenga su registro local de Codex.

## Opciones avanzadas

- `CODEX_HOME` indica la carpeta principal de Codex. Si tiene un valor no vacío, este tiene prioridad y desactiva la detección automática de Windows y WSL.
- `CODEX_CLI_PATH` indica la ruta del ejecutable o del script de inicio de la CLI de Codex (`codex`, `codex.exe` o `codex.cmd`, según corresponda).
- `CODEX_USAGE_TIMEZONE` define la zona horaria para agrupar los datos por día. Por defecto se usa la del sistema y, si no está disponible, UTC.

## Desarrollo

Codex Usage Desktop usa React 19, Vite, Tauri v2 y un motor nativo en Rust para procesar los datos de uso.

Instala Node.js `^24.15.0 || >=26.0.0`, `pnpm`, Rust, [sccache](https://github.com/mozilla/sccache#installation) (`brew install sccache` en macOS o `cargo install sccache --locked`) y las dependencias del sistema de Tauri v2. Después, inicia la aplicación de escritorio.

```bash
pnpm install
pnpm tauri dev
```

Ejecuta las siguientes comprobaciones.

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

Usa `pnpm tauri build` para generar los paquetes de instalación.

Las compilaciones de Rust usan sccache mediante `.cargo/config.toml` con la compilación incremental desactivada. Ejecuta `sccache --show-stats` para consultar los aciertos de caché. La integración continua usa la caché de GitHub Actions y las compilaciones locales usan la caché del disco local.

## Historial de estrellas

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Gráfico de la evolución de las estrellas en GitHub" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
