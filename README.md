# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.\
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

## Shared game rooms

`npm start` runs the React development server on port 3000 and the room API on loopback port 3001. Open the development server and select **Create online game**, then choose the Game Master name players will see and a GM password. Share the player link with your group. Phones on the same Wi-Fi should use the network address printed by the development command, rather than `localhost`.

Players enter their real names when they join. Approve their phones in **Player Reference** and use those names in the roster and trait dropdowns. On **Town**, players can open their own role and revisit the private instructions they received during opening. **Roles** contains the public role reference. **Message History** shows game messages, responses, and private conversations. Opening and night use a dark theme with a moon. Day uses a light golden theme with a sun. At the start of each night, a Zoom reminder asks players to mute their microphones and turn off their cameras. It closes after 10 seconds, or immediately when they tap **Got it**.

In **Town**, tap a name to edit that player’s role or trait guesses, and tap the role beside their name to read its details. Your own role and any known traits are set by the storyteller. You can still guess whether you have a hidden trait. In **Roles**, tap a category title to read about that group, or tap a role to mark it **In Game**, **Out of Game**, or assign it to one or more players. Each player’s guess has its own confidence setting. Guesses and the role filter save on the device for that player and room.

Private player notes sit at the bottom of each player’s details. Notes, guesses, drafts, and your own submitted entries save in the browser for your real name and room. Rejoin with the same name on the same browser and game link to recover them.

Use **Begin opening**, then work through **Opening actions**. Each card contains the GM choices, a suggested phone message, and any player reply or follow-up result. Edit the message as needed and choose **Send to phone**. **Reset edits** restores the suggested text and any selections changed since you opened the card or last sent the message. At the Villain’s opening step, choose three unused good roles in the same card before sending. The Villain can use **View Your Bluff Roles** in that message or beneath their name in Town. A game prompt opens on the recipient’s phone and requires acknowledgment or a choice. Players can use **Hide 15s** and **Open now** to return sooner.

Role and visible trait assignments are private during setup. The opening prompt reveals the player’s assignment with its name and icon. **Finish opening** sends any assigned roles still awaiting a reveal, including when the GM marked a card **Done** without sending it.

Use **Record reply here** for a spoken answer, **Edit reply** to correct a recorded choice, or **Resend to phone** to let the player choose again. If the original choice caused a confirmed night death, changing that choice also updates the affected death. **Done** is checked when the prompt is complete. Completed choice cards show the selected players and their roles. The GM can check or uncheck **Done** at any time during the phase. A **STOP!** marks an unfinished dependency. **Send anyway** overrides it.

**Finish opening** opens **Day**. Record one accusation per living player and use **Start vote** to show the accused on player phones. Record a dead player’s one-time vote with **Use final vote**. In **Execution**, pick a player or leave **No execution** selected. **Finish day** applies that decision and opens **Night**. Review **Night outcomes**, then use **Finish night** at the bottom to return to **Day** and clear the accusation list. If a flagged death is still unchecked, choose whether to record it before continuing or leave that player alive. You can browse all panels at any time. The live phase changes with the phase buttons. The **Finish** button for the active screen stays at the bottom of the browser while you scroll.

The Vampire starts without a Minion and marks a player during Opening. On later nights, the Vampire can mark a player and choose a different player to kill. The GM sees the active mark in **Execution**. If the town executes the marked player, they become an evil Vampire Spawn at the start of Night and stay dead. The Vampire and Spawn receive private notices, and the Gravekeeper still receives the role the player had when executed.

When the Hero blocks the Villain, the default phone prompt explains that the Villain cannot attack. **Ignore Hero Ability** in **Night outcomes** clears the Villain’s action so the GM can send the usual prompt again. **Restore Hero Ability** reapplies the ruling for that night. **Allow Grim Reaper Attack** waives the Grim Reaper’s daytime-death restriction for the night and keeps the execution on record.

The GM can switch between **Player Reference** and **Characters** in the roster panel. Both views edit role, stance, killed status, and final vote. In **Player Reference**, select a name to view their role and traits, send a message, replace their phone, or remove the player. Approve new phones from the roster row. **Game room** in the left menu holds the invite link and GM name. The trait dropdowns show players’ assigned roles, and night results apply Lucky once per player.

Use **Send bluffs to phone** in **Start → Villain bluffs** or on the Villain’s row in **Player Reference** to send the current list at any point in the game. **View Your Bluff Roles** in Town shows the latest list. When a player switches devices, open their details and choose **Replace phone**, have them rejoin with the same real name, and approve the new phone. Their role and game messages follow the existing seat.

When a player submits a choice that expects a result, the prompt stays open with their selections locked. In the same action card, the GM can edit the suggested result, send it, or use **Revise result** to send a correction. A result from a phone choice appears in the same prompt. A result from a manual choice opens its own prompt. Both are recorded in **Message History**, and the Bedmaker’s result uses a number from 0 to 2. Removing a target reopens any choice that depended on that target.

Open **End Game** from the GM menu when you’re ready to conclude play. Review the roster and traits, choose the final outcome, and send the results. Approved players see the announcement and can reveal everyone’s role, traits, alignment, and status. Afterward, **Reset this game** clears the game and device-side notes and guesses while keeping the invite link and phone approvals. **Start a new game with a new link** opens a separate room and leaves the completed reveal available to the old room’s players.

In **Game room**, select **Start a new game**, enter the new room’s GM password, and confirm. This ends the current game for its players and opens a fresh lobby with a new invite link. To resume the previous game, open its direct link and sign in with its original GM password.

Players can tap the GM’s name in **Town** to open a private conversation, or tap a player’s name and choose **Message**. The GM can open **Private messages** to see the full log. Incoming messages addressed to the GM offer **Reply** and **Close** in a pop-up. Messages from the GM can be optional or require an acknowledgment or reply. Players can hide a conversation with an outstanding required response for 15 seconds.

The GM browser automatically saves roster and game changes through the Node.js API. Player browsers check for updates about every 1.2 seconds. Marking a player killed or assigning a visible trait syncs automatically. Saint, Recluse, and Lucky appear privately for the assigned player, while Drunk is hidden. The standalone console at the home page saves its workspace in that browser and restores it when reopened.

Life and final-vote status belong to a player record and survive role changes and phone replacement. Opening and night choices, including replies entered by the GM, are recorded per player, role assignment, and turn. The console and room server share the night rules for eligibility, protection, deaths, and ability use.

## Hosting

For a hosted game, set `DATABASE_URL` to a PostgreSQL connection string and serve the app over HTTPS. The server creates the room table on first use. Game state, seats, and messages persist in PostgreSQL after server restarts. Each room update commits in one transaction, and player notes and guesses stay on the device.

To run without a container, use Node.js 22 as in the `Dockerfile`. Build with `npm ci` and `npm run build`, then start with `npm run serve`. The production server serves both the frontend and the room API. It listens on port 3000 and accepts `PORT` and `HOST` overrides.

Run `CI=true npm run predeploy` before releasing. For releases to PostgreSQL, also run the room suite with `CLOCKTOWER_TEST_DATABASE_URL` pointed at a test database. The suite creates and removes its own schemas.

For Northflank, deploy the repository as a combined service using the root `Dockerfile`, expose HTTP port 3000, and link a PostgreSQL add-on’s connection string as the runtime secret `DATABASE_URL`. The service’s public HTTPS address is the base for GM and player links. [Northflank Node.js hosting guide](https://northflank.com/guides/how-to-deploy-a-nodejs-application).

Local development works without PostgreSQL. With `DATABASE_URL` unset, it reads and writes `.clocktower/<room-id>.json` under the server’s working directory. `CLOCKTOWER_DATA_DIR` overrides the directory. Existing file-backed rooms remain available on that server, and PostgreSQL starts with its own rooms. Run a single server for a file-backed directory.

Run the UI tests with `CI=true npm test -- --watchAll=false --runInBand` and the room API tests with `npm run test:rooms`. Set `CLOCKTOWER_TEST_DATABASE_URL` to run the API suite against PostgreSQL. It creates and drops isolated test schemas.
