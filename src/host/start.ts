import './style.css';
import './title.css';
import './selector.css';
import { iconUrl } from '../shared/logo.ts';

document.head.append(Object.assign(document.createElement('link'), { rel: 'icon', href: iconUrl() }));
// With the code of a room this is one more screen for the match that runs there; without, the one that runs it.
if (new URLSearchParams(location.search).has('room')) void import('./friend.ts');
else void import('./main.ts');
