using EnglishLearning.API.Infrastructure;
using EnglishLearning.Application;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Speaking;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EnglishLearning.API.Controllers;

[ApiController]
[Authorize]
[Route("api/speech")]
public class SpeechController(SpeechCapabilities capabilities, VoskClient vosk, PiperClient piper, GrammarService grammar) : ControllerBase
{
    public const int MaxAudioBytes = Wav.SampleRate * 2 * Wav.MaxSeconds + 4096;

    [HttpGet("capabilities")]
    public Task<SpeechCapabilitiesDto> Capabilities(CancellationToken ct) => capabilities.GetAsync(User.IsInRole(Roles.Child), ct);

    /// <summary>Transcribes a 16 kHz mono WAV recording on this server (Vosk). The audio is processed in memory and never stored.</summary>
    [HttpPost("transcribe"), EnableRateLimiting("speech"), RequestSizeLimit(MaxAudioBytes + 64 * 1024)]
    public async Task<ActionResult<TranscriptionDto>> Transcribe(IFormFile audio, CancellationToken ct)
    {
        if (audio.Length is 0 or > MaxAudioBytes) return this.Problem(400, $"Recordings can be up to {Wav.MaxSeconds} seconds.");
        if (!await vosk.AvailableAsync(ct)) return this.Problem(503, "Speech recognition is not available on this server right now. You can type instead.");
        await using var ms = new MemoryStream();
        await audio.CopyToAsync(ms, ct);
        var (pcm, error) = Wav.ReadPcm16kMono(ms.GetBuffer().AsSpan(0, (int)ms.Length));
        if (pcm is null) return this.Problem(400, error);
        try { return await vosk.TranscribeAsync(pcm, ct); }
        catch (SpeechUnavailableException ex) { return this.Problem(503, ex.Message); }
    }

    /// <summary>Natural voice from Piper on this server (WAV). Clients fall back to the browser voice on 503.</summary>
    [HttpPost("tts"), EnableRateLimiting("speech")]
    public async Task<IActionResult> Tts(TtsRequest req, CancellationToken ct)
    {
        if (!await piper.AvailableAsync(ct)) return this.Problem(503, "Server voices are not set up.");
        try { return File(await piper.SynthesizeAsync(req.Text, ct), "audio/wav"); }
        catch (SpeechUnavailableException ex) { return this.Problem(503, ex.Message); }
    }

    /// <summary>Grammar check for any text (writing tasks, transcripts): LanguageTool when installed, otherwise built-in rules.</summary>
    [HttpPost("grammar"), EnableRateLimiting("speech")]
    public Task<GrammarCheckDto> Grammar(GrammarCheckRequest req, CancellationToken ct) => grammar.CheckAsync(req.Text, req.FromSpeech, ct);
}

public record TtsRequest([System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.StringLength(PiperClient.MaxChars, MinimumLength = 1)] string Text);

[ApiController]
[Authorize]
[Route("api/speaking")]
public class SpeakingController(TutorService tutor) : ControllerBase
{
    private bool IsChild => User.IsInRole(Roles.Child);

    [HttpGet("scenarios")]
    public Task<IReadOnlyList<ScenarioSummaryDto>> Scenarios(CancellationToken ct) => tutor.ScenariosAsync(IsChild, ct);

    [HttpGet("sessions")]
    public Task<IReadOnlyList<SpeakingSessionSummaryDto>> History(CancellationToken ct) => tutor.HistoryAsync(User.Id(), ct);

    [HttpPost("sessions")]
    public async Task<ActionResult<SpeakingSessionDto>> Start(StartSessionRequest req, CancellationToken ct)
    {
        var (s, error) = await tutor.StartAsync(User.Id(), IsChild, req.Scenario, ct);
        return s is not null ? s : this.Problem(404, error);
    }

    [HttpGet("sessions/{id:guid}")]
    public async Task<ActionResult<SpeakingSessionDto>> Get(Guid id, CancellationToken ct) => await tutor.GetAsync(User.Id(), id, ct) is { } s ? s : NotFound();

    [HttpPost("sessions/{id:guid}/reply"), EnableRateLimiting("speech")]
    public async Task<ActionResult<ReplyResponseDto>> Reply(Guid id, ReplyRequest req, CancellationToken ct)
    {
        var (r, error) = await tutor.ReplyAsync(User.Id(), IsChild, id, req, ct);
        return r is not null ? r : error == "not found" ? NotFound() : this.Problem(409, error);
    }

    [HttpPost("sessions/{id:guid}/end")]
    public async Task<ActionResult<SpeakingSessionDto>> End(Guid id, CancellationToken ct) => await tutor.EndAsync(User.Id(), id, ct) is { } s ? s : NotFound();

    /// <summary>Learners can delete any of their conversations, or all of them.</summary>
    [HttpDelete("sessions/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct) => await tutor.DeleteAsync(User.Id(), id, ct) ? NoContent() : NotFound();

    [HttpDelete("sessions")]
    public async Task<IActionResult> DeleteAll(CancellationToken ct) { await tutor.DeleteAsync(User.Id(), null, ct); return NoContent(); }
}

[ApiController]
[Authorize]
[Route("api/pronunciation")]
public class PronunciationController(PronunciationService pronunciation) : ControllerBase
{
    [HttpGet("sets")]
    public IReadOnlyList<PronunciationSetDto> Sets() => PronunciationService.Sets();

    [HttpPost("check"), EnableRateLimiting("speech")]
    public Task<PronunciationResultDto> Check(PronunciationCheckRequest req, CancellationToken ct) => pronunciation.CheckAsync(User.Id(), req, ct);

    [HttpGet("history")]
    public Task<IReadOnlyList<PronunciationHistoryDto>> History(CancellationToken ct) => pronunciation.HistoryAsync(User.Id(), ct);
}

[ApiController]
[Authorize]
[Route("api/listening")]
public class ListeningController(ListeningService listening) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<ListeningSummaryDto>> List(CancellationToken ct) => listening.ListAsync(ct);

    [HttpGet("{slug}")]
    public async Task<ActionResult<ListeningExerciseDto>> Get(string slug, CancellationToken ct) => await listening.GetAsync(slug, ct) is { } x ? x : NotFound();
}
