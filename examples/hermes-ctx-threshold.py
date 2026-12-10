"""Print the token count where Hermes Agent compacts a chat, for examples/hermes-ctx-hook.mjs.

Run by Hermes's own Python with hermes-agent importable (the hook does this). Argument: one JSON object with
the chat's `model`, `provider`, `base_url`, `api_mode` and `context_length` (from a `post_api_request` payload).
Prints `{"enabled": bool, "threshold_tokens": int}`: Hermes's own compression config (threshold, per-model
`model_thresholds`, `threshold_tokens` cap, built-in model overrides) and its ContextCompressor, so the number
follows Hermes's rules rather than a copy of them.

These are Hermes internals, not a public API: a Hermes update may break this script, and the hook then measures
against the whole window. Two inputs are approximated: the output reservation is Gemini's default for a Gemini
chat and none otherwise (a `max_tokens` you set yourself isn't counted), and a summariser-window cap that Hermes
only learns at run time is ignored.
"""

import json
import sys
import types


def main() -> None:
    chat = json.loads(sys.argv[1])
    from agent.agent_init import _parse_compression_config
    from agent.context_compressor import ContextCompressor
    from agent.gemini_model_family import GEMINI_DEFAULT_MAX_OUTPUT_TOKENS
    from agent.gemini_urls import is_native_gemini_base_url
    from hermes_cli.config import get_config_path
    from hermes_cli.config_effective import load_user_config_effective

    model, provider = str(chat.get("model") or ""), str(chat.get("provider") or "")
    base_url, api_mode = str(chat.get("base_url") or ""), str(chat.get("api_mode") or "")
    context_length = int(chat["context_length"])
    config = load_user_config_effective(get_config_path()) or {}
    agent = types.SimpleNamespace(
        model=model, provider=provider, base_url=base_url, api_mode=api_mode, max_tokens=None, quiet_mode=True
    )
    settings = _parse_compression_config(agent, config)
    # Hermes's _compressor_max_tokens, without loading provider plugins: only Gemini reserves output implicitly.
    gemini = provider.lower() in ("gemini", "google", "google-gemini", "google-ai-studio")
    reserve = GEMINI_DEFAULT_MAX_OUTPUT_TOKENS if gemini or is_native_gemini_base_url(base_url) else None
    compressor = ContextCompressor(
        model=model,
        threshold_percent=settings.threshold,
        quiet_mode=True,
        base_url=base_url,
        api_key="",
        config_context_length=context_length,
        provider=provider,
        api_mode=api_mode,
        max_tokens=reserve,
        model_thresholds=settings.model_thresholds,
        threshold_tokens_cap=settings.threshold_tokens,
    )
    print(json.dumps({"enabled": bool(settings.enabled), "threshold_tokens": int(compressor.threshold_tokens)}))


if __name__ == "__main__":
    main()
