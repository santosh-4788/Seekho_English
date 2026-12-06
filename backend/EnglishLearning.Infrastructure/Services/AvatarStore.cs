namespace EnglishLearning.Infrastructure.Services;

/// <summary>
/// Profile pictures are stored outside any static-file root and served only through an authorised endpoint.
/// Uploads are accepted only if their leading bytes match PNG, JPEG or WebP, whatever the file name claims.
/// </summary>
public class AvatarStore(string root)
{
    public const long MaxBytes = 1_000_000;

    public static string? DetectImageType(ReadOnlySpan<byte> head)
    {
        if (head.Length >= 8 && head[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return "png";
        if (head.Length >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF) return "jpg";
        if (head.Length >= 12 && head[..4].SequenceEqual("RIFF"u8) && head[8..12].SequenceEqual("WEBP"u8)) return "webp";
        return null;
    }

    public static string ContentType(string fileName) => Path.GetExtension(fileName) switch
    {
        ".png" => "image/png",
        ".webp" => "image/webp",
        _ => "image/jpeg",
    };

    /// <summary>Saves bytes as {userId}.{ext}; returns the stored file name.</summary>
    public async Task<string> SaveAsync(Guid userId, byte[] bytes, string ext, CancellationToken ct)
    {
        Directory.CreateDirectory(root);
        foreach (var old in Directory.EnumerateFiles(root, $"{userId:N}.*")) File.Delete(old);
        var name = $"{userId:N}.{ext}";
        await File.WriteAllBytesAsync(Path.Combine(root, name), bytes, ct);
        return name;
    }

    public string? PathFor(string? fileName)
    {
        if (string.IsNullOrEmpty(fileName) || fileName != Path.GetFileName(fileName)) return null;
        var p = Path.Combine(root, fileName);
        return File.Exists(p) ? p : null;
    }

    public void Delete(string? fileName)
    {
        var p = PathFor(fileName);
        if (p is not null) File.Delete(p);
    }
}
