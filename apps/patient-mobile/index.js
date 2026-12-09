import { registerRootComponent } from 'expo';
import { startupGuard } from '../../packages/mobile-runtime/ui/StartupGuard';

// Root is required lazily inside the guard, so an error while the app loads shows a message instead of a blank screen.
registerRootComponent(startupGuard(() => require('./Root').default, 'Medicuria Patient'));
