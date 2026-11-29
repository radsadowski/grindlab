package metrics

import (
	"fmt"
	"reflect"
)

// Registry resolves adapters by their stable provider name, not application
// configuration provided by a user or frontend request.
type Registry struct {
	providers map[string]Provider
}

// NewRegistry validates and indexes adapters once during service construction.
func NewRegistry(providers ...Provider) (*Registry, error) {
	registry := &Registry{providers: make(map[string]Provider, len(providers))}
	for _, provider := range providers {
		if provider == nil || reflect.ValueOf(provider).IsNil() {
			return nil, fmt.Errorf("metrics: provider must not be nil")
		}
		name := provider.Spec().Name
		if name == "" {
			return nil, fmt.Errorf("metrics: provider name is required")
		}
		if _, exists := registry.providers[name]; exists {
			return nil, fmt.Errorf("metrics: provider %q is registered more than once", name)
		}
		registry.providers[name] = provider
	}
	return registry, nil
}

// Provider returns the requested adapter only when it has been explicitly registered.
func (r *Registry) Provider(name string) (Provider, bool) {
	provider, ok := r.providers[name]
	return provider, ok
}
