import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveAgentConversation } from "../../../../node_modules/@earendil-works/pi-roam/plugins/sessions/agent-conversation.ts";

export default defineFacet((host) => serveAgentConversation(host));
