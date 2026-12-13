# Galo Stars web interfaces

The official Firebase website and Android app share the React screens in `src/official`. The shared screens reuse the original login, task, reward, celebration and news components. Android bundles the `build:official` output into its WebView. The website mounts the same application with its own Firebase adapter. [Official design reference](../docs/android/official-design.md) · [Android host](../android/spark/) · [Web adapter](../spark-web/)

The `build:original` entry renders a demonstration household in memory, with the components in `src/components`, `src/pages` and `src/lib` and the data in `src/original/data.ts` in place of the retired server's API client. [Original-design demo](../docs/android/original-design.md)
