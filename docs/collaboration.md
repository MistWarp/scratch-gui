# Live collaboration

Everyone in a live session talks to one server, and nobody's browser is special. The server is
`collab-server`, a Cloudflare Worker with one Durable Object per room. It keeps the project and puts everybody's
edits in one order.

## How an edit travels

1. An edit changes the VM straight away. `VmBridge` compares the VM with its last known copy (the mirror), turns the
   difference into small JSON edits and submits them to the `Session`.
2. The session applies them to its copy of the shared document, remembers them as waiting, and sends them.
3. The room applies them, gives them the next sequence number, stores them and sends them to everyone.
4. Another editor takes back its own waiting edits, applies the commit, puts its waiting edits on top again, and
   passes only the records that changed to its VM and workspace.

Edits are patches to records such as one block or one costume, so people can change different parts of one script
at the same time. The last write wins when two people change the same value.

Edits made at the same time can still disagree: one person deletes the block another person is attaching to. Every
copy runs the same `repair` after applying edits, which keeps scripts as trees, moves orphans to the top level,
keeps names unique and keeps used variables and broadcasts. Repair has to be deterministic. Never let it depend on
the order of a `Map`, on time or on anything outside the document.

Records from other people are never trusted to have the right shape. `shape.ts` puts missing or wrong fields right, or
leaves the record out, before it enters the document, so nobody can send something that stops others from saving. Add
new record fields the VM relies on there.

Each commit carries a hash of the whole document. A client whose hash differs, or that missed a number, asks for the
project again (`resync`). That should not happen: it means `applyEdits` gave two answers, so treat the console
warning as a bug.

## Connections

A client that loses its connection keeps working. It reconnects with its member id and secret, gets the commits it
missed, and then sends its waiting edits in the order they were made. If it missed too many, it gets the whole
project and keeps its waiting edits. After ten minutes without a connection it gives up and the person keeps their
copy.

The room survives Durable Object restarts because commits and a snapshot are in its SQLite storage. If the server
lost the room, an editor opens it again from their own copy, and the others join that one with the editor key they
were given. That key works for ten minutes and stops working when the host kicks someone or changes a role.
People who leave while they are still uploading files can finish that within ten minutes.

A room remembers the epochs it has had. Someone who comes back from an epoch it does not know is turned away, because
the code now belongs to other people and their project must not replace the one in the editor. Only the owner secret,
or for project sessions another editor of that project, can replace a room that is still remembered.

When the host opens another project, the client keeps it until the server confirms it, and sends it again after a
reconnect.

People who drop out stay in the list for 20 seconds. If the host is gone for that long, the editor who has been
there longest becomes the host. The person who opened the room gets it back when they return, because their browser
keeps an owner secret. A room that has been empty for 15 minutes is deleted with its project.

## Who may do what

The server checks every message. Roles are `edit` and `watch`, and only the host can approve requests, change roles,
kick people, open another project for everyone or end the session. The invite link carries a key, so people who use
it skip the request. Project sessions send the MistWarp token to the server, which asks the API for the person's role
on that project, and again every few minutes while they are connected. Someone removed from the project is dropped,
and someone whose role changed gets the new one. The owner secret of a project session is worth nothing without a
role on the project. A person who was kicked cannot come back for 10 minutes.

Until someone has joined, the server accepts only small messages from them, drops them after 20 seconds of silence and
keeps at most 32 such connections per room. A message can be 24 MB, a project's code 24 MB and all files together
400 MB. A project that is full still takes edits that make it smaller. Files that nothing uses are dropped once a room
holds more than 250 MB.

## The project itself

The person who opens a room uploads their project as files with the code taken out, and the code as a snapshot of the
document. Joining loads those files with the normal project loader, takes over the shared ids (`adoptBase`), and then
pulls whatever changed since.

Costumes, sounds and the base files travel over HTTP and are named by their md5. When someone asks for a file the
server does not have, the server asks the room for it (`wanted`), and anyone who has it uploads it. A file whose content
does not match its md5 is kept only until a matching one arrives.

When someone declines an extension, or the server never heard where one comes from, the editor records it as an
unloaded extension. Without that the VM could not open the saved project again.

Variable values, sprite positions and other things a running project changes are shared only when someone edits them
in the editor, never while the project runs.

`WorkspaceView` redraws the scripts that changed, waits while someone is dragging a block, and leaves a script alone
while its text field is open. Undo still works afterwards because blocks keep their ids.

## Projects in the locked editor

A project that runs its own code is open in a sandboxed copy of the editor (`src/modules/locked-editor`), and that
code can change anything in there. The page outside therefore keeps the real `Session`: the connection, the room keys,
the account and everything only a host may do. Its own copy of the project never runs the code.

`serveFrame` in the page outside and `joinThroughPage` in the locked editor connect the two over a frame link:

1. The locked editor asks to join. It gets the shared document and a short description of the room, and never the
   invite, the owner secret or the token.
2. `FrameSession` stands in for `Session` there, with its own `Replica`, so the `VmBridge` inside works as it does
   everywhere else. It sends numbered edits.
3. `PageRelay` checks who may edit and the shape of every message, limits sizes and rates, checks files against their
   md5, and submits the edits to the real session. Edits and presence cross as JSON text, because a structured clone
   can hold shared references that take forever to walk.
4. `StateFollower` works out what changed in the page's copy and sends that back, with the number of the last edit it
   has heard and a hash. When the hashes differ the locked editor gets the whole project again, at most twice a second.

While the session lasts, the copy in the page outside is the newest one. If the locked editor closes or stops
answering, saving and "Open again" use that copy. Once the session ends, a locked editor that is still open has the
newest copy again.

Treat everything that comes out of the locked editor as hostile. Project code can change what its own person may change,
and nothing else.

The code runs for everyone in the session, each in their own locked editor. Blocks whose built-in extension the shared
document does not list, such as JavaScript blocks, turn that extension on for whoever receives them.

## Running and deploying the server

```sh
cd collab-server
npx wrangler dev --port 8791
npx wrangler deploy
```

Build the editor with `MW_COLLAB_SERVER=http://localhost:8791` to use it. The development server ignores
that variable, because a polyfill replaces `process.env` there. Raise `COLLAB_VERSION` when an old editor could
not work with the new server. Old editors are then told to reload.

## Tests

`collab-document.test.ts` applies random simultaneous edits and checks that every copy ends up the same.
`collab-room.test.ts` runs real sessions against the real room over fake sockets. `service.test.js` connects two VMs
through the whole service. `locked-session.test.js` adds a locked editor to a page and connects the two.
