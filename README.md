# Watchdog timeout settings

First-token and stream-idle deadlines for DeepSeek Harness model requests, with
per-provider and per-model overrides.

**Repository:** <https://github.com/joker-ryan/deepseek-harness-watchdogtimeout>

The page lives in the left sidebar as **Watchdog timeout settings**. It lists the
deadlines each model actually uses, so a model with an override is visible
instead of hidden behind a selector.

## What it does

A model request that stays silent past its deadline ends with a `TIMEOUT`
failure. That is the code the agent loop already treats as retryable, so the
configured provider retry policy decides what happens next. This plugin never
retries on its own.

Two deadlines apply to one model-call stream:

| Deadline | Starts when | Expires when |
| --- | --- | --- |
| First token | the stream is first read | no model output arrived yet |
| Stream idle | the previous chunk was consumed | the provider stays silent |

Neither deadline runs while the consumer is working. Tool execution always
happens after a call's `assistant/message` is recorded and before the next step
opens, so it never consumes a budget, and the idle timer is disarmed between
reads.

**Off by default.** Nothing is intercepted until you turn on *Enforce the
deadlines* and save.

## Install

```sh
dsh plugin --profile <profile> add dsh-watchdog-timeout
```

Restart the host once: the profile is composed at boot, so a newly installed
bundle is not loaded by an already-running host.

## Configure

Open **Watchdog timeout settings** in the sidebar. Global deadlines are whole
seconds; per-model overrides accept either field and inherit the other. Saving
writes through the Settings config editor, so the values land in the profile's
`cordis.patch.yml` row and survive restarts.

The same values can be edited directly under the row's `config`:

```yaml
- id: watchdog-timeout
  name: dsh-watchdog-timeout
  config:
    enabled: true
    firstTokenTimeoutMs: 60000
    streamIdleTimeoutMs: 180000
    modelOverrides:
      '["my-provider","my-model"]':
        firstTokenTimeoutMs: 90000
```

Override keys are `JSON.stringify([provider, model])`; the page writes them for
you.

## Limits

- Deadlines are whole seconds, from 1 to 2,147,000.
- The watchdog notifies by ending the stream. It cannot force an adapter to close
  a socket it ignores; the bundled adapters already abort on stream cancellation.
- A provider that ships its own idle deadline keeps it as well; whichever budget
  is shorter wins.

## License

MIT
