import license from "../../LICENSE?raw";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Choice } from "@/components/Choice";
import { inbox } from "@/components/site";
import {
  IconArrowRight,
  IconCheck,
  IconLock,
  IconChat,
  IconShield,
  IconEmail,
  IconSend,
} from "@/components/icons";
import { Spinner } from "@/components/ui";
import { useApp } from "@/store";
import { SettingsHeader, LegalShell, legalBack } from "./SettingsScreen";
import { Developer, SiteFooter } from "./SiteFooter";

const topics = [
  "Support",
  "Query",
  "Complaint",
  "General",
  "Report a bug",
  "Feature request",
  "Accessibility",
  "Privacy",
  "Permission request",
  "Other",
].map((value) => ({ label: value, value }));
const endpoint = "https://formspree.io/f/mbgypkrb";
const examples: Record<string, string> = {
  Support: "What did you try, and where did you get stuck?",
  Complaint: "What happened, and what outcome would you like?",
  "Permission request": "Which material would you like to use? Include the purpose, audience, location and dates.",
  "Report a bug": "Share your browser, the steps you took and what happened. Use made-up examples.",
  Privacy: "Describe your privacy question without sharing personal chat details.",
};
let nextSend = 0;
export function ContactView() {
  const previous = useApp((s) => s.previousScreen);
  const setScreen = useApp((s) => s.setScreen);
  const [topic, setTopic] = useState(previous === "permissions" ? "Permission request" : "Support");
  const [status, setStatus] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState("");
  const [length, setLength] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (status === "sent") done.current?.focus();
  }, [status]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending.current) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const name = text("name"),
      email = text("email"),
      message = text("message");
    setError("");
    if (text("_gotcha")) {
      setError("Please leave the website field empty.");
      return;
    }
    if (
      !name ||
      name.length > 80 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ||
      email.length > 254 ||
      message.length < 10 ||
      message.length > 3000
    ) {
      setError("Enter your name, a valid email address and a message of 10 to 3,000 characters.");
      (
        form.elements.namedItem(!name ? "name" : message.length < 10 ? "message" : "email") as HTMLElement
      )?.focus();
      return;
    }
    if (Date.now() < nextSend) {
      setError("Please wait a few seconds before sending another message.");
      return;
    }
    if (!navigator.onLine) {
      setError("You're offline. Reconnect to send your message.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 18000);
    setStatus("sending");
    try {
      // Build a fresh payload with an explicit field list. No file, app state or page URL is attached.
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
        body: new URLSearchParams({
          name,
          email,
          topic,
          message,
          _subject: "Chat Reconstructor | " + topic,
          _gotcha: "",
        }),
      });
      if (response.status === 429) {
        nextSend = Date.now() + 30000;
        throw Error("busy");
      }
      if (!response.ok) throw Error("failed");
      nextSend = Date.now() + 15000;
      form.reset();
      setLength(0);
      setStatus("sent");
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === "busy"
          ? "Too many messages. Wait 30 seconds and try again."
          : "We couldn't confirm delivery. Your message is still here. Try again or email the developer directly.",
      );
      setStatus("ready");
    } finally {
      clearTimeout(timeout);
      pending.current = null;
    }
  }
  return (
    <div className="public-view">
      <SettingsHeader
        title="Contact"
        duplicateTitle
        onBack={() =>
          setScreen(
            previous === "permissions"
              ? "permissions"
              : previous === "about"
                ? "about"
                : previous === "settings"
                  ? "settings"
                  : "landing",
          )
        }
      />
      <div className="contact-grid">
        <section className="contact-intro">
          <span className="contact-icon">
            <IconChat size={24} />
          </span>
          <h1>Get in touch</h1>
          <p>
            Need help with an export, have a suggestion or want to report a problem? Send a message to Ubaid Ahmad.
          </p>
          <div className="mail-line">
            <IconEmail size={20} />
            <a href={"mailto:" + inbox}>{inbox}</a>
          </div>
          <Developer />
          <div className="safety-note">
            <IconLock size={16} />
            <div>
              <strong>Keep chats private</strong>
              <p>Use made-up examples. Leave out chat files, phone numbers, passwords and private links.</p>
            </div>
          </div>
        </section>
        <section className="contact-paper">
          {status === "sent" ? (
            <div className="sent-note" role="status">
              <span className="contact-icon">
                <IconCheck size={24} />
              </span>
              <h2 tabIndex={-1} ref={done}>
                Message sent
              </h2>
              <p>Thank you. Any reply will go to the email address you entered.</p>
              <button className="btn btn-primary" onClick={() => setScreen("landing")}>
                Back to home
              </button>
              <button className="inline-site" onClick={() => setStatus("ready")}>
                Write another message
              </button>
            </div>
          ) : (
            <form onSubmit={submit} method="post" aria-label="Contact form">
              <fieldset disabled={status === "sending"}>
                <div>
                  <label htmlFor="topic">How can we help?</label>
                  <Choice id="topic" value={topic} onChange={setTopic} options={topics} label="How can we help?" />
                </div>
                <div className="contact-pair">
                  <div>
                    <label htmlFor="sender-name">Your name</label>
                    <input
                      id="sender-name"
                      name="name"
                      type="text"
                      className="input"
                      required
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Name"
                    />
                  </div>
                  <div>
                    <label htmlFor="reply-email">Email address</label>
                    <input
                      id="reply-email"
                      name="email"
                      type="email"
                      className="input"
                      required
                      maxLength={254}
                      autoComplete="email"
                      placeholder="you@example.com"
                    />
                  </div>
                </div>
                <label className="trap" aria-hidden="true">
                  Leave this website field blank
                  <input name="_gotcha" autoComplete="off" tabIndex={-1} />
                </label>
                <div>
                  <div className="message-label">
                    <label htmlFor="contact-message">Message</label>
                    <small>{length} / 3,000</small>
                  </div>
                  <textarea
                    id="contact-message"
                    className="textarea"
                    name="message"
                    rows={5}
                    required
                    minLength={10}
                    maxLength={3000}
                    onChange={(e) => setLength(e.currentTarget.value.length)}
                    placeholder={examples[topic] ?? "Tell us a little more. Please use at least 10 characters."}
                  />
                </div>
                <p className="form-help">
                  Only the contact details, topic and message you enter will be sent. No chats are attached.{" "}
                  <a href="#/privacy" target="_blank" rel="noopener noreferrer">
                    Privacy policy
                  </a>
                </p>
                {error && (
                  <p role="alert" className="contact-error">
                    {error}
                  </p>
                )}
                <button type="submit" className="btn btn-primary">
                  {status === "sending" ? (
                    <>
                      <Spinner size={16} /> Sending…
                    </>
                  ) : (
                    <>
                      <IconSend size={16} /> Send message
                    </>
                  )}
                </button>
              </fieldset>
            </form>
          )}
        </section>
      </div>
      <SiteFooter />
    </div>
  );
}

export function PermissionsView() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <LegalShell title="Permissions" onBack={legalBack}>
      <div className="safety-note">
        <IconShield size={24} />
        <div>
          <strong>Check your permission before you copy</strong>
          <p>
            Before using even one line of code, a word of copy or part of the interface, check what the license
            covers. If you need permission beyond that license, get written approval from the rights holder first.
          </p>
        </div>
      </div>
      <h2>Project code and interface</h2>
      <p>
        Chat Reconstructor is open source. The MIT License is written permission to use, copy, modify, merge,
        publish, distribute, sublicense and sell the covered software and documentation. It covers the interface
        code included in the project. Keep the copyright and permission notices with copies or substantial
        portions. You do not need a separate email for a use the license permits.
      </p>
      <details className="license-text">
        <summary>Read the MIT License</summary>
        <pre>{license}</pre>
      </details>
      <h2>Branding, imagery and endorsements</h2>
      <p>
        Do not present a fork as an official release or suggest that the developer, WhatsApp or Meta endorses it.
        Ask for written authorization before using the developer’s likeness or representing the project in a
        partnership. For any material outside the license, copying, republishing or adapting it without required
        permission is prohibited, even for a small excerpt.
      </p>
      <h2>Third-party material</h2>
      <p>
        Fonts, icons and libraries carry their own terms. Check the{" "}
        <a href="./THIRD_PARTY_NOTICES.txt" download>
          third-party notices
        </a>{" "}
        before redistributing a bundle. The project cannot give you permission on someone else’s behalf.
      </p>
      <h2>Private chats and exported images</h2>
      <p>
        The software license gives you no rights to other people’s messages, photos, voice notes or personal
        information. Obtain any required consent before importing, sharing or publishing. Use fictional
        conversations for demonstrations. A screenshot is a reconstruction, not proof of authorship.
      </p>
      <h2>Request written approval</h2>
      <ol>
        <li>Identify the material, release and intended use. Include a public link if useful.</li>
        <li>
          Explain where it will appear, who will see it, what you will change and whether it is for commercial use.
        </li>
        <li>
          Specify dates and the credit you plan to display. Keep the written reply and stay within its scope.
        </li>
      </ol>
      <p>
        A request or a lack of reply is not approval. These guidelines preserve rights already granted by the MIT
        License, other applicable licenses and applicable law.
      </p>
      <p>
        Contact <Developer label="Ubaid Ahmad" /> at <a href={"mailto:" + inbox}>{inbox}</a> or select Request
        permission to open the contact form.
      </p>
      <button className="btn btn-primary" onClick={() => setScreen("contact")}>
        Request permission <IconArrowRight size={16} />
      </button>
    </LegalShell>
  );
}
