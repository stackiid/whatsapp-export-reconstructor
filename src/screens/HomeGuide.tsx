import { useId, useState, type ReactNode } from "react";
import { useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import { Reveal } from "@/components/ui";
import {
  IconArrowRight,
  IconBookmark,
  IconCheck,
  IconDoc,
  IconEye,
  IconLock,
  IconMedia,
  IconSearch,
  IconShield,
  IconTrash,
  IconUsers,
  IconChevronDown,
  IconUpload,
} from "@/components/icons";

const features = [
  {
    name: "Search",
    icon: IconSearch,
    title: "Find the plan you made last summer.",
    copy: "Search by a phrase, a date or a participant. Open a result to read the messages before and after it.",
  },
  {
    name: "Media",
    icon: IconMedia,
    title: "See what came with the chat.",
    copy: "Browse photos, voice notes and documents together. Missing attachments are marked so you know what the export left out.",
  },
  {
    name: "Saved",
    icon: IconBookmark,
    title: "Pick up where you left off.",
    copy: "Mark a message to find it again in this session. Open Saved in the chat toolbar to jump back to it.",
  },
];

export function ReaderTour() {
  const [tab, setTab] = useState(0);
  const current = features[tab];
  return (
    <Reveal>
      <section className="home-feature" aria-labelledby="features">
        <div>
          <p className="home-kicker">Inside the reader</p>
          <h2 tabIndex={-1} id="features">
            Your chats, in context.
          </h2>
          <p className="home-explain">
            Read a saved conversation in a familiar layout. Choose a tool to see it in a fictional group chat.
          </p>
          <div className="home-tabs" role="group" aria-label="Explore reader features">
            {features.map(({ name, icon: Icon }, i) => (
              <button
                type="button"
                key={name}
                aria-pressed={i === tab}
                aria-controls="reader-sample"
                onClick={() => setTab(i)}
              >
                <Icon size={16} /> {name}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="feature-caption">
            <h3>{current.title}</h3>
            <p>{current.copy}</p>
          </div>
        </div>
        <div className="demo-wrap" id="reader-sample">
          <div className="demo-chat">
            <div className="demo-title">
              <div>
                <IconUsers size={20} />
              </div>
              <span>
                Weekend crew<small>Fictional example</small>
              </span>
              <current.icon size={20} />
            </div>
            <div className="demo-body wallpaper" key={current.name}>
              {tab === 0 && (
                <>
                  <div className="demo-date">Saturday, 12 July</div>
                  <div className="demo-in">
                    <b>Maya</b>Where are we meeting?<small>09:14</small>
                  </div>
                  <div className="demo-out">
                    By the <mark>lake</mark> at ten.<small>09:15</small>
                  </div>
                  <div className="demo-in">
                    <b>Ari</b>I’ll bring the picnic blanket.<small>09:16</small>
                  </div>
                </>
              )}
              {tab === 1 && (
                <>
                  <div className="demo-date">Shared media</div>
                  <div className="demo-in">
                    <b>Maya</b>
                    <span className="demo-photo" aria-label="Illustration of a lake" role="img" />
                    Our spot by the lake<small>09:20</small>
                  </div>
                  <div className="demo-out">
                    <IconDoc size={16} /> Trail map.pdf<small>09:28</small>
                  </div>
                </>
              )}
              {tab === 2 && (
                <>
                  <div className="demo-date">Saved messages</div>
                  <div className="demo-out">
                    <IconBookmark size={12} /> By the lake at ten.<small>09:15</small>
                  </div>
                  <div className="demo-in">
                    <b>Ari</b>
                    <IconBookmark size={12} /> Take the north entrance. The other gate is closed.<small>09:21</small>
                  </div>
                </>
              )}
            </div>
            <div className="demo-foot">
              <IconCheck size={16} />
              {["1 match for “lake”", "1 photo and 1 document", "2 marked messages"][tab]}
            </div>
          </div>
        </div>
      </section>
    </Reveal>
  );
}

export function PrivacyTour() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <Reveal>
      <section className="trust-block" aria-labelledby="private-reading">
        <div>
          <p className="home-kicker">
            <IconShield size={20} /> Privacy by default
          </p>
          <h2 id="private-reading">
            Your file stays
            <br />
            on your device.
          </h2>
          <p className="trust-copy">
            Your browser opens the file, searches messages and creates downloads on this device.
            The reader never uploads your chats. There are no ads or tracking scripts.
          </p>
          <button type="button" className="home-more" onClick={() => setScreen("privacy")}>
            Read the privacy policy <IconArrowRight size={16} />
          </button>
        </div>
        <div className="trust-list">
          <article>
            <IconLock size={20} />
            <div>
              <h3>Try it offline</h3>
              <p>
                Load this page, disconnect from the internet, then open a file and search it. Keep the tab open.
                Reloading the site may need a connection.
              </p>
            </div>
          </article>
          <article>
            <IconEye size={20} />
            <div>
              <h3>You choose what stays</h3>
              <p>
                By default, reloading closes the chat. Saving a copy is optional. Anyone with access to the same browser
                profile may be able to reopen it.
              </p>
            </div>
          </article>
          <article>
            <IconTrash size={20} />
            <div>
              <h3>Clear your session</h3>
              <p>
                Use Storage to remove a saved copy or clear local data. Your original files, downloads and any copies
                you shared stay where you put them.
              </p>
            </div>
          </article>
          <button type="button" className="home-more" onClick={() => setScreen("storage")}>
            Review local storage <IconArrowRight size={16} />
          </button>
        </div>
      </section>
    </Reveal>
  );
}

export function SharingGuide() {
  return (
    <Reveal>
      <section className="share-guide" aria-labelledby="sharing">
        <p className="home-kicker">Before you share</p>
        <h2 id="sharing">Keep private details private.</h2>
        <div className="share-steps">
          <article>
            <span>
              <IconSearch size={24} />
            </span>
            <h3>Choose the right messages</h3>
            <p>
              In Export, select a date range, a participant or just the records you need. Check the count and the chat
              title.
            </p>
          </article>
          <article>
            <span>
              <IconEye size={24} />
            </span>
            <h3>Review the redactions</h3>
            <p>
              Use the redaction preview to check names, phone numbers and message text. Look inside photos and documents
              for visible personal details.
            </p>
          </article>
          <article>
            <span>
              <IconDoc size={24} />
            </span>
            <h3>Check your copy</h3>
            <p>
              Choose TXT for a simple transcript, PDF for pages or ZIP for attached files. Open the result yourself
              before sending it to someone else.
            </p>
          </article>
        </div>
      </section>
    </Reveal>
  );
}

function Answer({ question, children }: { question: string; children: ReactNode }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="faq-row">
      <h3>
        <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
          {question}
          <IconChevronDown size={16} />
        </button>
      </h3>
      <div className="faq-answer" id={id} aria-hidden={!expanded} inert={!expanded}>
        <div>
          <div className="faq-copy">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function HomeQuestions({ pick }: { pick: () => void }) {
  const limits = useApp((s) => s.limits);
  const setScreen = useApp((s) => s.setScreen);
  return (
    <Reveal>
      <section className="home-faq" aria-labelledby="questions">
        <div>
          <p className="home-kicker">Frequently asked questions</p>
          <h2 tabIndex={-1} id="questions">
            Before you import
          </h2>
          <p className="home-explain">
            Free to use, with no account or phone verification. You only need a WhatsApp export.
          </p>
        </div>
        <div>
          <Answer question="Which files can I open?">
            <p>
              Choose one or more WhatsApp exports. The current limits are {formatBytes(limits.maxArchiveBytes)} per ZIP
              and {formatBytes(limits.maxTextBytes)} per TXT. Available memory, the number of files and expanded sizes
              can limit large archives.
            </p>
            <button className="home-more" onClick={() => setScreen("settings")}>
              Check file limits <IconArrowRight size={16} />
            </button>
          </Answer>
          <Answer question="Can the site see my messages?">
            <p>
              The reader does not send your conversation to the host. The host receives ordinary page requests, which
              can include your IP address. Use a device and browser profile you trust. A browser extension with page
              access could read what you see.
            </p>
          </Answer>
          <Answer question="Where are my chats stored?">
            <p>
              Open chats live in this tab. You can choose to save one original file in this browser. A saved TXT does
              not include companion files selected separately. Avoid saving on shared devices.
            </p>
            <button className="home-more" onClick={() => setScreen("storage")}>
              Manage storage <IconArrowRight size={16} />
            </button>
          </Answer>
          <Answer question="Why are some messages or files missing?">
            <p>
              The reader can only reconstruct what was exported. Omitted attachments, deleted content and read receipts
              cannot be recovered. If you have the files, open Media to review and match them.
            </p>
          </Answer>
          <Answer question="How do I show my messages on the right?">
            <p>
              Open the chat and choose “Which participant are you?” Search for your name or number and choose “This is
              me”. This only changes how the reader displays that conversation.
            </p>
          </Answer>
          <Answer question="What happens when I open a link?">
            <p>
              The reader does not fetch previews. Opening a link can contact the destination or start your phone or
              email app. Check the address before following it. To read the surrounding chat instead, choose View
              message in Media → Links.
            </p>
          </Answer>
          <Answer question="Can I restore a chat in WhatsApp?">
            <p>
              This is an independent, read-only viewer. It cannot sign into your account, restore a database backup or
              send messages to a conversation.
            </p>
          </Answer>
          <Answer question="How do I report a problem without sharing my chat?">
            <p>
              GitHub Issues is public. Use made-up messages to show the problem. Leave out real names, screenshots,
              exports, phone numbers and private links.
            </p>
            <button className="home-more" onClick={() => setScreen("about")}>
              Support and licenses <IconArrowRight size={16} />
            </button>
          </Answer>
        </div>
      </section>
      <div className="home-finish">
        <div>
          <h2>Ready to read your chat?</h2>
          <p>Choose a ZIP or TXT file on this device.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={pick}>
          <IconUpload size={16} />
          Choose a file
        </button>
      </div>
    </Reveal>
  );
}
