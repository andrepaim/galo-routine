# Galo Stars web interfaces

The official Firebase website and Android app share the React screens in `src/official`. The shared screens reuse the original login, task, reward, celebration and news components. Android bundles the `build:official` output into its WebView. The website mounts the same application with its own Firebase adapter. [Official design reference](../docs/android/official-design.md) · [Android host](../android/spark/) · [Web adapter](../spark-web/)

The default Vite entry point serves the legacy self-hosted PWA. The separate `build:original` entry renders a demonstration household in memory. [Original-design demo](../docs/android/original-design.md) · [Legacy PWA operations](../docs/legacy-self-hosting.md)
