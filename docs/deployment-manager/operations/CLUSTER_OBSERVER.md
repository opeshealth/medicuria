# Read-only cluster observation

The SEDM observer queries the explicitly configured Kubernetes context using the locally installed `kubectl`. It reads Nodes and Deployments. The deployment query includes the configured namespace and the existing production chart label `app.kubernetes.io/instance=<installation-name>`. Node results include only names listed in the hospital deployment configuration.

The observer reports allow-listed conditions, declared capacity, allocatable resources, kubelet version, replica counts and generation counters. It excludes annotations, environment variables, container specifications, condition messages, credentials and application logs. An absent configured node remains explicitly unreported. Missing or failed observations never become healthy metrics.

`ObserveCluster(context, config)` returns both collections. `ClusterCommand(context, config, kind, name)` supplies the fixed `health`, `nodes list`, `nodes inspect`, `services list` and `services inspect` views. Here application services are the existing Helm Deployments. Restart, drain, failover and arbitrary Kubernetes kinds are refused by this read-only interface.

Each process has a twenty-second deadline and a fifteen-second Kubernetes request timeout. Standard output is bounded to two MiB and standard error is discarded because authentication plugins can emit sensitive text. JSON resource kind, response shape, namespace and installation label are validated before projection. Inspect commands require a valid explicit resource name.

The local Kubernetes configuration and its authentication plugins are an administrator-managed trust boundary. The observer does not create kubeconfig files or provision authentication. Use a context whose RBAC grants only the required infrastructure reads. Nodes are a cluster-scoped Kubernetes resource even though SEDM returns only configured hospital nodes. The API server can therefore require an infrastructure read role distinct from application namespace roles.

The implementation has controlled-response and local process-failure tests. Live Kubernetes, network partition, hardware capacity and hospital acceptance evidence remain pending. Resource requests/capacity observations do not measure clinical workload capacity or authorize production activation.

The command syntax follows the official [`kubectl get` reference](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/).
