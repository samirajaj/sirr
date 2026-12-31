# Direct rooms for local testing

The invited website offers a small browser-to-browser text trial. Use fictional messages on a trusted local network that allows peer connections. A shared Wi-Fi name alone does not ensure this. Client isolation, VPNs, blocked multicast and browser policy may prevent connections. Use separate browser profiles for testing on one computer. Keep both tabs open and in the foreground during setup.

## Try a room

1. Sign in with an [invited account](ACCOUNTS.md). Select **Create a temporary room**, choose a duration and press **Start room**. The account service supplies the initial deadline. The default is one hour, with a minimum of five minutes and a maximum of one day.
2. Select **Invite a guest**. Copy the invitation link to one trusted guest in private or show them its QR code. The link can include local network information. Do not publish it, log it or use a link shortener.
3. The guest opens the link and selects **Join room**. They need no account. They privately return the **Reply code** to the host. The host pastes it and selects **Connect guest**. Allow up to three minutes from generating the invitation to finish both confirmations. Cancel and issue a new invitation if the attempt fails.
4. Compare the entire code in person or on a trusted call. Stop if it differs or if you cannot verify the other person. Both people must select **The codes match**. Use a separate invitation for each of up to seven guests. Late arrivals have no replay.
5. The host can select **End room** and confirm. Guests can leave independently. Refreshing or closing the host tab ends the session. Leaving requires a new invitation to rejoin.

## Trust and lifetime

- WebRTC data channels use a direct connection from each guest to the host. No STUN or TURN service is configured. The host forwards and can read, omit or change text. A guest trusts the host for sender labels and delivery. A comparison is specific to one guest and host. It does not authenticate the entire group.
- The account service checks the host session when issuing the deadline. The room then operates independently. Signing out elsewhere does not terminate an existing peer connection. The browsers check time on operations and on a timer. Suspended tabs, clock differences and network interruptions can delay detection. A modified client can bypass local controls.
- Invitations travel in a URL fragment that the page removes on startup. A clipboard, browser history, screenshots, an external messaging app or a participant can retain copies. The app keeps up to 100 lines in memory per open room, with at most 1,024 UTF-16 code units per message. Disconnect, navigation or expiry clears the local session. No physical erasure guarantee is made.
- No room messages, replies or network candidates are submitted to the account API. The page request still reaches the web host. The host account request still uses a normal authenticated session. There is no shared application relay, database history, public room directory or automatic reconnection.
- This is a separate development profile from the [isolated relay](../architecture/adr/003-temporary-isolation.md) and [MLS experiment](../experiments/ROOMS.md). Real network and device testing, an independently verified group protocol, server-enforced membership and expiry, deployment isolation and ingress inspection remain open for the public service.

## Reproduce

Run the [account browser test](ACCOUNTS.md#deployment-and-verification) with Chrome or Edge. It checks the three-context exchange, a malformed reply, comparison, late admission, guest storage, account database isolation and closure over local HTTPS. The web tests check input rejection and deadline enforcement. Run `node scripts/docker/account-access.mjs` to check origin, session and lifetime bounds with disposable PostgreSQL.
