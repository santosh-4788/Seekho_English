using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Speaking;
using EnglishLearning.Infrastructure.Speaking;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace EnglishLearning.Tests;

public class SpeakingUnitTests
{
    [Theory]
    [InlineData("I am go to office every day.", "I am going to office every day.", "BE_BASE_VERB")]
    [InlineData("He don't like tea.", "He doesn't like tea.", "DONT_3RD")]
    [InlineData("She go to school.", "She goes to school.", "THIRD_PERSON_S")]
    [InlineData("Did you went there?", "Did you go there?", "DID_PAST")]
    [InlineData("We discussed about the plan.", "We discussed the plan.", "DISCUSS_ABOUT")]
    [InlineData("Please return back the book.", "Please return the book.", "REDUNDANT_BACK")]
    [InlineData("I need some informations.", "I need some information.", "UNCOUNTABLE_PLURAL")]
    [InlineData("I ate a apple.", "I ate an apple.", "A_AN_VOWEL")]
    [InlineData("He is one of my friend.", "He is one of my friends.", "ONE_OF_PLURAL")]
    [InlineData("I am working here since two years.", "I am working here for two years.", "SINCE_DURATION")]
    [InlineData("I am agree with you.", "I agree with you.", "AM_AGREE")]
    [InlineData("This is more better.", "This is better.", "MORE_COMPARATIVE")]
    [InlineData("I am having a car.", "I have a car.", "HAVING_POSSESSION")]
    [InlineData("Myself Rahul from Pune.", "My name is Rahul from Pune.", "MYSELF_NAME")]
    [InlineData("Yesterday I go to the market.", "Yesterday I went to the market.", "PAST_TIME_BASE")]
    [InlineData("Two days ago she eat pizza.", "Two days ago she ate pizza.", "PAST_TIME_BASE")]
    [InlineData("Last week, he goes to Delhi.", "Last week, he went to Delhi.", "PAST_TIME_BASE")]
    [InlineData("He make it go faster.", "He makes it go faster.", "THIRD_PERSON_S")]
    public void Basic_grammar_finds_and_fixes_common_mistakes(string input, string expected, string rule)
    {
        var issues = BasicGrammar.Check(input);
        Assert.Contains(issues, i => i.RuleId == rule);
        Assert.NotNull(Assert.Single(issues, i => i.RuleId == rule).MessageHindi);
        Assert.Equal(expected, BasicGrammar.Apply(input, issues));
    }

    [Theory]
    [InlineData("I am going to the office.")]
    [InlineData("Does he go to school?")]
    [InlineData("Can she have tea now?")]
    [InlineData("Why does he work so late?")]
    [InlineData("He goes there every day and she has a car.")]
    [InlineData("I am reading a book about an hour of history.")]
    [InlineData("We discussed the plan at a university.")]
    [InlineData("I have lived here for two years, since 2020.")]
    [InlineData("I agree. It is better now.")]
    [InlineData("I am sorry, I am tired and I am having lunch.")]
    [InlineData("Yesterday I went to the market.")]
    [InlineData("Last week she didn't come.")]
    [InlineData("Yesterday I could go there.")]
    [InlineData("Let it go, let her study.")]
    public void Basic_grammar_does_not_flag_correct_sentences(string input) => Assert.Empty(BasicGrammar.Check(input));

    [Fact]
    public void Word_diff_reports_correct_missing_and_extra_words()
    {
        var r = WordDiff.Compare("I live in Pune.", "i leave in pune city");
        Assert.Equal(4, r.ExpectedWords);
        Assert.Equal(3, r.Matched);
        Assert.Equal(["correct", "missing", "extra", "correct", "correct", "extra"], r.Tokens.Select(t => t.Status));
        Assert.Equal("live", r.Tokens[1].Word);
        Assert.Equal(0, WordDiff.Compare("Hello", "").Matched);
    }

    [Fact]
    public void Wav_reader_accepts_only_16k_mono_pcm()
    {
        var ok = SpeakingTests.MakeWav(16000, 1, 16000);   // one second
        var (pcm, err) = Wav.ReadPcm16kMono(ok);
        Assert.Null(err);
        Assert.Equal(32000, pcm!.Length);
        Assert.NotNull(Wav.ReadPcm16kMono(SpeakingTests.MakeWav(44100, 1, 100)).Error);
        Assert.NotNull(Wav.ReadPcm16kMono(SpeakingTests.MakeWav(16000, 2, 100)).Error);
        Assert.NotNull(Wav.ReadPcm16kMono(SpeakingTests.MakeWav(16000, 1, 16000 * 61)).Error);
        Assert.NotNull(Wav.ReadPcm16kMono("not audio at all, not audio at all, not audio"u8).Error);
    }

    [Fact]
    public void Transcripts_are_tidied_and_fillers_counted()
    {
        Assert.Equal("I am go to office.", Fluency.TidyTranscript("i am go   to office"));
        Assert.Equal(3, Fluency.FillerCount("um I think uh you know it is fine"));
    }
}

public class SpeakingTests : IDisposable
{
    private TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private static async Task<Device> Learner(TestHost host, string name, string role = "Adult")
    {
        await host.CreateUserAsync(name, role);
        var d = host.NewDevice();
        await d.LoginAsync(name, "Learner123");
        return d;
    }

    public static byte[] MakeWav(int rate, short channels, int samples)
    {
        var data = samples * channels * 2;
        using var ms = new MemoryStream();
        using var w = new BinaryWriter(ms);
        w.Write("RIFF"u8); w.Write(36 + data); w.Write("WAVE"u8);
        w.Write("fmt "u8); w.Write(16); w.Write((short)1); w.Write(channels); w.Write(rate); w.Write(rate * channels * 2); w.Write((short)(channels * 2)); w.Write((short)16);
        w.Write("data"u8); w.Write(data); w.Write(new byte[data]);
        return ms.ToArray();
    }

    [Fact]
    public async Task Without_services_the_basic_tutor_runs_a_full_conversation()
    {
        var d = await Learner(_host, "kabir");
        var caps = await d.GetJsonAsync<SpeechCapabilitiesDto>("/api/speech/capabilities");
        Assert.False(caps.AiTutor);
        Assert.Equal("basic", caps.GrammarChecker);
        Assert.False(caps.ServerRecognition);
        Assert.True(caps.BrowserRecognitionAllowed);

        var scenarios = await d.GetJsonAsync<List<ScenarioSummaryDto>>("/api/speaking/scenarios");
        Assert.Equal(34, scenarios.Count);   // 24 role-plays + 10 mock interviews (Phase 6)
        var r = await d.PostAsync("/api/speaking/sessions", new { scenario = "hr-interview" });
        Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
        var session = (await r.Content.ReadFromJsonAsync<SpeakingSessionDto>(TestHost.Json))!;
        Assert.Equal("basic", session.Engine);
        Assert.Equal(2, session.Messages.Count);   // opening + first question

        async Task<ReplyResponseDto> Say(string text, string mode = "text", int? ms = null)
        {
            var res = await d.PostAsync($"/api/speaking/sessions/{session.Id}/reply", new { text, inputMode = mode, durationMs = ms });
            Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
            return (await res.Content.ReadFromJsonAsync<ReplyResponseDto>(TestHost.Json))!;
        }
        var first = await Say("i am go to office every day and he don't like it", "voice", 6000);
        Assert.Equal("I am going to office every day and he doesn't like it.", first.Learner.Feedback!.Corrected);
        Assert.NotNull(first.Learner.Feedback.ExplanationHindi);
        Assert.StartsWith("Good try!", first.Tutor.Text);
        await Say("I have three years of experience in accounts.");
        await Say("I want to grow in a bigger company.");

        var ended = (await (await d.PostAsync($"/api/speaking/sessions/{session.Id}/end", new { })).Content.ReadFromJsonAsync<SpeakingSessionDto>(TestHost.Json))!;
        Assert.Equal("measured", ended.Assessment!.Source);
        Assert.Equal(3, ended.Assessment.Metrics.LearnerTurns);
        Assert.Equal(2, ended.Assessment.Metrics.GrammarIssues);
        Assert.NotNull(ended.Assessment.Metrics.WordsPerMinute);
        Assert.Null(ended.Assessment.Ai);
        Assert.Equal(HttpStatusCode.Conflict, (await d.PostAsync($"/api/speaking/sessions/{session.Id}/reply", new { text = "more" })).StatusCode);
        Assert.Equal(10, (await d.GetJsonAsync<DashboardDto>("/api/dashboard")).TotalXp);

        // private history, deletable
        Assert.Single(await d.GetJsonAsync<List<SpeakingSessionSummaryDto>>("/api/speaking/sessions"));
        var other = await Learner(_host, "lata");
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/speaking/sessions/{session.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await d.Http.DeleteAsync($"/api/speaking/sessions/{session.Id}")).StatusCode);
        Assert.Empty(await d.GetJsonAsync<List<SpeakingSessionSummaryDto>>("/api/speaking/sessions"));
    }

    [Fact]
    public async Task Children_only_see_child_friendly_scenarios_and_no_browser_recogniser()
    {
        var child = await Learner(_host, "chotu", "Child");
        var list = await child.GetJsonAsync<List<ScenarioSummaryDto>>("/api/speaking/scenarios");
        Assert.NotEmpty(list);
        Assert.DoesNotContain(list, s => s.Audience == "adults");
        Assert.Equal(HttpStatusCode.NotFound, (await child.PostAsync("/api/speaking/sessions", new { scenario = "hr-interview" })).StatusCode);
        Assert.False((await child.GetJsonAsync<SpeechCapabilitiesDto>("/api/speech/capabilities")).BrowserRecognitionAllowed);
    }

    [Fact]
    public async Task Pronunciation_compares_words_and_listening_exercises_work_with_quizzes()
    {
        var d = await Learner(_host, "meera");
        var sets = await d.GetJsonAsync<List<PronunciationSetDto>>("/api/pronunciation/sets");
        Assert.Equal(14, sets.Count);
        var r = await (await d.PostAsync("/api/pronunciation/check", new
        {
            expected = "Very well, thank you.", recognised = "wery well thank you", engine = "vosk",
            words = new[] { new { word = "wery", conf = 0.41, start = 0.0, end = 0.4 }, new { word = "well", conf = 0.98, start = 0.4, end = 0.8 } },
        })).Content.ReadFromJsonAsync<PronunciationResultDto>(TestHost.Json);
        Assert.Equal(75, r!.AccuracyPercent);
        Assert.Equal(["wery"], r.UnsureWords);
        var browser = await (await d.PostAsync("/api/pronunciation/check", new { expected = "Very well", recognised = "very well", engine = "browser",
            words = new[] { new { word = "very", conf = 0.1, start = 0.0, end = 0.0 } } })).Content.ReadFromJsonAsync<PronunciationResultDto>(TestHost.Json);
        Assert.Empty(browser!.UnsureWords);   // only Vosk confidences are reported
        Assert.Equal(2, (await d.GetJsonAsync<List<PronunciationHistoryDto>>("/api/pronunciation/history")).Count);

        var exercises = await d.GetJsonAsync<List<ListeningSummaryDto>>("/api/listening");
        Assert.Equal(30, exercises.Count);
        var x = await d.GetJsonAsync<ListeningExerciseDto>($"/api/listening/{exercises[0].Slug}");
        Assert.True(x.Lines.Count >= 3);
        Assert.True(x.Questions.Count >= 3);
        var push = await d.PushAsync(new
        {
            operationId = Guid.NewGuid(), type = "quiz.submit", clientTime = DateTime.UtcNow,
            payload = new { id = Guid.NewGuid(), quizKey = x.QuizKey, mode = "listening", responses = x.Questions.Select(q => new { questionKey = q.Key, response = q.Answer, selfCorrect = (bool?)true }).ToList() },
        });
        Assert.Equal("applied", push.Results[0].Outcome.ToString().ToLowerInvariant());
        // listening questions need their audio, so they never appear in general quizzes or topic lists
        var topics = await d.GetJsonAsync<List<TopicInfoDto>>("/api/quizzes/topics");
        Assert.DoesNotContain(topics, t => t.Key == "listening" && t.Questions > 300);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await d.Http.PostAsync("/api/speech/transcribe", new MultipartFormDataContent { { new ByteArrayContent(MakeWav(16000, 1, 100)), "audio", "a.wav" } })).StatusCode);
    }

    // ------------------------------------------------------------------ with fake services

    private sealed class FakeHttp(Func<HttpRequestMessage, string, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int Calls;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            Interlocked.Increment(ref Calls);
            var body = req.Content is null ? "" : await req.Content.ReadAsStringAsync(ct);
            return respond(req, body);
        }
    }

    private static HttpResponseMessage JsonResponse(object o) => new(HttpStatusCode.OK) { Content = JsonContent.Create(o) };

    [Fact]
    public async Task Ai_tutor_language_tool_and_piper_are_used_when_configured()
    {
        var aiTurns = 0;
        var ollama = new FakeHttp((req, body) =>
        {
            if (req.RequestUri!.AbsolutePath == "/api/tags") return JsonResponse(new { models = new[] { new { name = "test-model:latest" } } });
            if (body.Contains("Evaluate the LEARNER"))
                return JsonResponse(new { message = new { content = JsonSerializer.Serialize(new { grammar = 3, sentenceStructure = 4, vocabulary = 3, relevance = 5, strengths = new[] { "Clear answers" }, improvements = new[] { "Use -ing after am" }, summary = "Good effort.", summaryHindi = "अच्छी कोशिश।" }) } });
            aiTurns++;
            if (aiTurns == 2) return JsonResponse(new { message = new { content = "not json" } });   // a broken answer → basic fallback
            Assert.Contains("Grammar checker findings", body);
            return JsonResponse(new { message = new { content = JsonSerializer.Serialize(new { reply = "Good try! Which floor is your office on?", correction = new { needed = true, corrected = "I am going to the office.", explanation = "Use am + -ing.", explanationHindi = "am के बाद -ing लगाइए।" }, alternatives = new[] { "I'm heading to the office." }, vocabulary = new[] { new { word = "commute", meaning = "daily journey to work" } } }) } });
        });
        var lt = new FakeHttp((req, body) => req.RequestUri!.AbsolutePath == "/v2/languages" ? JsonResponse(Array.Empty<object>())
            : JsonResponse(new { matches = new[] { new { message = "The verb form seems wrong.", offset = 2, length = 5, replacements = new[] { new { value = "am going" } }, rule = new { id = "BE_VBP_IN", category = new { id = "GRAMMAR" } } } } }));
        var piper = new FakeHttp((req, _) => new HttpResponseMessage(req.Method == HttpMethod.Post ? HttpStatusCode.OK : HttpStatusCode.MethodNotAllowed)
            { Content = new ByteArrayContent(MakeWav(16000, 1, 1600)) });

        _host.Dispose();
        _host = new TestHost(b =>
        {
            b.UseSetting("Speech:Ollama:BaseUrl", "http://ollama.test");
            b.UseSetting("Speech:Ollama:Model", "test-model");
            b.UseSetting("Speech:LanguageTool:BaseUrl", "http://lt.test");
            b.UseSetting("Speech:Piper:BaseUrl", "http://piper.test/");
            b.ConfigureServices(s =>
            {
                s.AddHttpClient(OllamaClient.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => ollama);
                s.AddHttpClient(GrammarService.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => lt);
                s.AddHttpClient(PiperClient.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => piper);
            });
        });
        var d = await Learner(_host, "ravi");
        var caps = await d.GetJsonAsync<SpeechCapabilitiesDto>("/api/speech/capabilities");
        Assert.True(caps.AiTutor);
        Assert.Equal("languagetool", caps.GrammarChecker);
        Assert.True(caps.ServerVoice);

        var g = await (await d.PostAsync("/api/speech/grammar", new { text = "I am go to office." })).Content.ReadFromJsonAsync<GrammarCheckDto>(TestHost.Json);
        Assert.Equal("languagetool", g!.Source);
        Assert.Equal("I am going to office.", g.Corrected);
        Assert.NotNull(g.Issues[0].MessageHindi);   // Hindi added from the built-in rule that found the same mistake

        var s = (await (await d.PostAsync("/api/speaking/sessions", new { scenario = "tutor-office" })).Content.ReadFromJsonAsync<SpeakingSessionDto>(TestHost.Json))!;
        Assert.Equal("ai:test-model", s.Engine);
        var reply = (await (await d.PostAsync($"/api/speaking/sessions/{s.Id}/reply", new { text = "I am go to office." })).Content.ReadFromJsonAsync<ReplyResponseDto>(TestHost.Json))!;
        Assert.Equal("I am going to the office.", reply.Learner.Feedback!.Corrected);
        Assert.Equal("am के बाद -ing लगाइए।", reply.Learner.Feedback.ExplanationHindi);
        Assert.Equal("commute", reply.Learner.Feedback.Vocabulary[0].Word);
        Assert.Null(reply.Notice);
        var fallback = (await (await d.PostAsync($"/api/speaking/sessions/{s.Id}/reply", new { text = "It is on the fifth floor." })).Content.ReadFromJsonAsync<ReplyResponseDto>(TestHost.Json))!;
        Assert.NotNull(fallback.Notice);   // AI answer was unusable; basic tutor answered instead
        await d.PostAsync($"/api/speaking/sessions/{s.Id}/reply", new { text = "I take the metro to work." });
        var ended = (await (await d.PostAsync($"/api/speaking/sessions/{s.Id}/end", new { })).Content.ReadFromJsonAsync<SpeakingSessionDto>(TestHost.Json))!;
        Assert.Equal("ai", ended.Assessment!.Source);
        Assert.Equal(5, ended.Assessment.Ai!.Relevance);

        var wav1 = await d.PostAsync("/api/speech/tts", new { text = "Hello there" });
        Assert.Equal("audio/wav", wav1.Content.Headers.ContentType!.MediaType);
        var before = piper.Calls;
        await d.PostAsync("/api/speech/tts", new { text = "Hello there" });
        Assert.Equal(before, piper.Calls);   // second request served from the disk cache
    }

    [Fact]
    public async Task Vosk_transcription_follows_the_vosk_server_protocol()
    {
        // A fake vosk-server: no reply to config; one reply per audio chunk; a final result for the exact EOF text.
        var fake = WebApplication.CreateBuilder();
        fake.WebHost.UseUrls("http://127.0.0.1:0");
        var app = fake.Build();
        app.UseWebSockets();
        var chunks = 0;
        app.Run(async ctx =>
        {
            if (!ctx.WebSockets.IsWebSocketRequest) { ctx.Response.StatusCode = 400; return; }
            using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
            var buf = new byte[65536];
            while (true)
            {
                var r = await ws.ReceiveAsync(buf, CancellationToken.None);
                if (r.MessageType == WebSocketMessageType.Close) break;
                if (r.MessageType == WebSocketMessageType.Text)
                {
                    var t = Encoding.UTF8.GetString(buf, 0, r.Count);
                    if (t.Contains("config")) continue;
                    if (t == "{\"eof\" : 1}")
                    {
                        await ws.SendAsync(Encoding.UTF8.GetBytes("{\"result\":[{\"conf\":0.42,\"start\":0.9,\"end\":1.3,\"word\":\"office\"}],\"text\":\"office\"}"), WebSocketMessageType.Text, true, CancellationToken.None);
                        await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None);
                        break;
                    }
                    continue;
                }
                chunks++;
                var msg = chunks == 2
                    ? "{\"result\":[{\"conf\":1.0,\"start\":0.1,\"end\":0.3,\"word\":\"i\"},{\"conf\":0.95,\"start\":0.3,\"end\":0.5,\"word\":\"go\"}],\"text\":\"i go\"}"
                    : "{\"partial\":\"i\"}";
                await ws.SendAsync(Encoding.UTF8.GetBytes(msg), WebSocketMessageType.Text, true, CancellationToken.None);
            }
        });
        await app.StartAsync();
        try
        {
            var url = app.Urls.First().Replace("http://", "ws://");
            _host.Dispose();
            _host = new TestHost(b => b.UseSetting("Speech:Vosk:Url", url));
            var d = await Learner(_host, "sunil");
            Assert.True((await d.GetJsonAsync<SpeechCapabilitiesDto>("/api/speech/capabilities")).ServerRecognition);
            var res = await d.Http.PostAsync("/api/speech/transcribe", new MultipartFormDataContent { { new ByteArrayContent(MakeWav(16000, 1, 16000)), "audio", "a.wav" } });
            Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
            var t = (await res.Content.ReadFromJsonAsync<TranscriptionDto>(TestHost.Json))!;
            Assert.Equal("i go office", t.Text);
            Assert.Equal(3, t.Words.Count);
            Assert.Equal(1.0, t.Seconds);
            var bad = await d.Http.PostAsync("/api/speech/transcribe", new MultipartFormDataContent { { new ByteArrayContent(MakeWav(44100, 1, 100)), "audio", "a.wav" } });
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }
}
