# Code execution setup

Step 16 submits a single editor file to a configured Judge0 CE-compatible instance. It supports C, C++, Java, JavaScript, Python and TypeScript. The current editor text and optional standard input leave CodeFlux and are sent to that service. Only configure a provider that your team trusts with its code and input.

## Configure the server

1. Obtain an authorized Judge0 CE-compatible instance and its API URL. CodeFlux does not include a hosted execution service; local development can use a separately installed local Judge0 instance. See [Judge0 CE API documentation](https://ce.judge0.com/docs).
2. In `apps/server/.env`, set `JUDGE0_URL` to the service base URL, such as `https://your-judge0-host.example`. HTTPS is required except for `http://localhost`, `http://127.0.0.1`, or `http://[::1]` for local development. No new Supabase SQL is needed.
3. If the provider requires its standard `X-Auth-Token`, set `JUDGE0_AUTH_TOKEN`. For a RapidAPI gateway, set both `JUDGE0_RAPIDAPI_KEY` and `JUDGE0_RAPIDAPI_HOST` as provided by that gateway. Keep all keys in the server's ignored `.env` file and never paste them into chat or frontend files.
4. Confirm that the provider's language IDs match these defaults: C 50, C++ 54, Java 62, JavaScript 63, Python 71 and TypeScript 74. If they differ, configure e.g. `JUDGE0_LANGUAGE_PYTHON_ID` in the server `.env`; available overrides are listed in `apps/server/.env.example`. The actual language versions and limits depend on the instance.
5. Restart `npm run dev`. Without a configured URL, the Run button reports that execution is not configured.

## Verify

1. Sign in, open an authorized workspace and file, and select **Python** in the editor. Enter `print("Hello from CodeFlux")`.
2. In **Output**, leave standard input empty and click **Run code**. Check that the output is `Hello from CodeFlux` and the result is **Accepted**.
3. Try a syntax error and check that the compiler or error output is shown. Try a program that reads standard input by providing the input before clicking Run.
4. Test C, C++, Java, JavaScript and TypeScript with the IDs supported by your provider. For Java, the service's compile command commonly expects a class named `Main`; check the instance's language details.
5. In two browser sessions, confirm a result appears only in the tab that requested it. Verify a non-member cannot run code for that file. These live checks have not yet been performed from this environment.

## Behavior and limits

- CodeFlux runs the editor's current visible text using the selected language. This is not a terminal: input must be entered before the run, only one file is sent, and there is no interactive or multi-file execution.
- The server verifies authentication and file membership, limits source to 32 KiB and input to 8 KiB, allows up to 10 submissions per user per minute (`JUDGE0_MAX_RUNS_PER_MIN`) and one active or queued request per user, runs up to 4 simultaneous requests (`JUDGE0_MAX_CONCURRENT`), and queues up to 25 extra requests (`JUDGE0_MAX_QUEUE`) for up to 15 seconds (`JUDGE0_QUEUE_WAIT_MS`). If a client disconnects while queued, the job is dropped before reaching Judge0. These are in-memory, per-process limits, not a distributed quota.
- The server requests a two-second CPU limit, five-second wall limit and disabled network from Judge0. The execution instance is responsible for sandboxing, enforcing resource and network restrictions, isolation, retention and provider-side quotas. Configure and verify those controls on the chosen instance before exposing this feature to untrusted users. Do not run untrusted code directly on the CodeFlux server.
- The server polls for up to 35 seconds. A timeout, disconnect or navigation does not guarantee the remote job was canceled; inspect the result and provider before retrying. Returned output is bounded and long text is truncated. Results are not shared with other tabs or stored as snapshots. Service errors do not include source text or credentials.
- Automated tests use mock identity, database and Judge0 responses. They verify the integration protocol and interface but do not run a compiler, verify a real sandbox, or prove provider compatibility. Production build and live provider checks are separate.
