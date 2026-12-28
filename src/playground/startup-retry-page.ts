import {watchStartup} from './startup-retry';

watchStartup(() => {
    window.location.reload();
});
