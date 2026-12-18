import { Game } from './components/Game';
import { RoomApp } from './rooms/RoomApp';

function App() {
  const room = window.location.pathname.match(/^\/game\/([\w-]{16})\/?$/);
  return <div className="App">{room ? <RoomApp id={room[1]} gm={new URLSearchParams(window.location.search).get('gm') === '1'} /> : <Game />}</div>;
}

export default App;
