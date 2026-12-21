# nimiapp-utopia

NimiUtopia is an independent native desktop App with a Chinese interface. Explore an illustrated habitat, check a companion’s routine and leave a short greeting. You can also open the same conversation in your chosen chat app with an editable draft.

[User guide](NIMI_APP.md) · [中文使用说明](NIMI_APP.zh.md)

## Develop locally

Use Node.js 24.24 or a later 24.x release and pnpm 10.34.9. This checkout installs `@nimiplatform/sdk`, `@nimiplatform/kit` and `@nimiplatform/app-shell` `0.27.0`, `@nimiplatform/app-tools` `0.18.0`, and `@nimiplatform/nimi-coding` `0.7.1` from the public npm registry. The protected native binding is resolved automatically through Kit's platform optional dependencies.

Run these commands from this repository:

~~~sh
pnpm install
pnpm check
pnpm typecheck
pnpm test
pnpm build
pnpm build:electron
~~~

The development renderer runs at `http://127.0.0.1:1455`. Use `pnpm dev:renderer` for layout work only. For Desktop supervision, sign in to the intended Home account and enable Developer Mode. Read the registration guidance below before launching.

## Protect an existing development registration

**Moving from `apps/utopia` to this independent checkout changes the project root.** The first `pnpm dev` here may create a new registration and a separate storage partition. The unchanged App ID `nimi.utopia` does not carry the old registration or its files across roots.

- To reopen an existing registration, work in its **original project root**. Run `pnpm exec nimi-app dev --shell electron --list-registrations` there. Only when Home identifies the intended registration for that same root, use `pnpm exec nimi-app dev --shell electron --resume <selector>` with its current selector. Refresh the list after Home restarts.
- A selector from the previous root cannot be used here. If the original registration cannot be verified, or you no longer have the source archives for your artwork, pause the switch. Preserve the old checkout, its registration and its storage. Do not remove the binding or create another registration as a recovery step.
- For a deliberately separate setup, `pnpm dev` launches the App under Home. If you have the original `.utopia` archive, open **画卷库**, choose **选择 .utopia 文件**, review the pack and select **仅存入洞天库** to save it without moving anyone. Moving companions requires a separate confirmation.

The Runtime keeps the active life space separately from the App’s artwork. Seeing the same companions does not confirm that imported packs or a wardrobe were recovered. This App does not transfer wardrobes between registrations.

## Check the experience

- Enable autonomous life for a companion in Home. The journal shows the current home even before an illustrated pack is selected. Preview a habitat, confirm the move and check the companion’s routine.
- Write a doorstep note and choose **打开聊天应用**. Verify that the chosen chat app opens the same conversation with an editable, unsent draft. If it cannot open, check that the local note is still available.
- Change the weather manually. Choose a text model for the optional scenery prompt, preview a change and confirm it separately. Changing the model invalidates the previous preview.
- Import the example in `public/samples`, reopen the App and check the imported pack and wardrobe.

## Architecture and packaging

The [manifest](nimi.app.yaml) declares the native carrier. The React renderer uses Vite, Tailwind, Kit and the public SDK. The Electron host sets the Nimi host profile before installing Kit’s protected bridge. App Shell mounts Nimi Center.

| Access | Purpose |
| --- | --- |
| `agent.life.read` and `agent.life.manage` | Read the current life space and submit an explicit settings change against its observed revision. |
| `agent.local` | Show the user’s companions and open their conversations. |
| `runtime.consume` | Use the optional `main` text generation slot for a scenery preview. The prompt excludes chat history and companion memories. |
| `nimi-mediated-default` storage | Keep validated imported packs and appearance preferences in the App’s storage partition. |

The Runtime owns autonomous activity. The App owns the four illustrated packs, scene editor, local labels, artwork and journal presentation. A place with an unfamiliar artwork tag still appears in the journal.

For an installable production archive, run `pnpm exec nimi-app check --production`, `pnpm exec nimi-app build --target windows-x86_64 --production`, and `pnpm exec nimi-app pack --target windows-x86_64 --production` on Windows x64. On Apple Silicon, use `macos-aarch64` for build and pack. A development archive produced without `--production` cannot be installed in Home.

All `@nimiplatform/*` dependencies resolve from the public npm registry and are locked in `pnpm-lock.yaml` for reproducible `pnpm install --frozen-lockfile` builds in CI.
