using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using HexoraITApi.Api.App;
using HexoraITApi.Api.Administrator;
using HexoraITApi.Api.Auth;
using HexoraITApi.Api.Interfaces;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.AuthenticatedEncryption;
using Microsoft.AspNetCore.DataProtection.AuthenticatedEncryption.ConfigurationModel;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var checkDataProtection = args is ["--check-data-protection"];
var builder = WebApplication.CreateBuilder(checkDataProtection ? [] : args);
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = HexoraITApi.Application.DataTransfer.ArchiveSchema.MaxArchiveBytes + 1024 * 1024;
    options.MemoryBufferThreshold = 64 * 1024;
});

builder.Services.AddDbContext<AppDbContext>(opt =>
    opt.UseNpgsql(builder.Configuration.GetConnectionString("Default")));

builder.Services.AddSingleton<AppMapper>();

builder.Services.AddScoped<IAppInitializer, AppInitializer>();
builder.Services.AddScoped<HexoraITApi.Application.Operations.OperationService>();
builder.Services.AddScoped<HexoraITApi.Application.Operations.OperationAdministrationService>();
builder.Services.AddHttpContextAccessor();

builder.Services.AddSingleton<IPasswordCipher, DataProtectionPasswordCipher>();
var dataProtectionKeysPath = builder.Configuration["FileStorage:DataProtectionKeysPath"] ?? 
                             throw new InvalidOperationException("FileStorage:DataProtectionKeysPath is not configured.");
var dataProtection = builder.Services.AddDataProtection()
    .SetApplicationName("HexoraITApi")
    .PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeysPath))
    .UnprotectKeysWithAnyCertificate()
    .UseCryptographicAlgorithms(new AuthenticatedEncryptorConfiguration
    {
        EncryptionAlgorithm = EncryptionAlgorithm.AES_256_CBC,
        ValidationAlgorithm = ValidationAlgorithm.HMACSHA256
    });

if (checkDataProtection)
    dataProtection.DisableAutomaticKeyGeneration();

builder.Services.AddScoped<IFileStorage, LocalFileStorage>();
builder.Services.AddScoped<IPasswordHasher, Pbkdf2PasswordHasher>();
builder.Services.AddScoped<IJwtTokenService, JwtTokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IAssetService, AssetService>();
builder.Services.AddScoped<IContactService, ContactService>();
builder.Services.AddScoped<IGroupService, GroupService>();
builder.Services.AddScoped<IIncidentService, IncidentService>();
builder.Services.AddScoped<InventoryService>();
builder.Services.AddScoped<StocktakeService>();
builder.Services.AddScoped<IKnowledgeService, KnowledgeService>();
builder.Services.AddScoped<ILicenseService, LicenseService>();
builder.Services.AddScoped<IPlanService, PlanService>();
builder.Services.AddScoped<IProjectService, ProjectService>();
builder.Services.AddScoped<IWorkTaskService, WorkTaskService>();
builder.Services.AddScoped<RecordOrderService>();
builder.Services.AddScoped<NetworkAssetSyncService>();
builder.Services.AddScoped<ISubnetService, SubnetService>();
builder.Services.AddScoped<IPrivateNoteService, PrivateNoteService>();
builder.Services.AddScoped<IDashboardLayoutService, DashboardLayoutService>();
builder.Services.AddScoped<IPasswordVaultService, PasswordVaultService>();
builder.Services.AddHostedService<PasswordTrashCleanup>();
builder.Services.AddScoped<IContractService, ContractService>();
builder.Services.AddScoped<IWarrantyService, WarrantyService>();
builder.Services.AddScoped<IFileExplorerService, FileExplorerService>();
builder.Services.AddScoped<IClientReportService, ClientReportService>();
builder.Services.AddScoped<IAdminUserService, AdminUserService>();
builder.Services.AddScoped<OrganizationCustomizationService>();
builder.Services.AddScoped<HexoraITApi.Application.Documentation.DocumentationService>();
builder.Services.AddSingleton<HexoraITApi.Application.Documentation.IDocumentationPdfRenderer, HexoraITApi.Application.Documentation.DocumentationPdfRenderer>();
builder.Services.AddScoped<IOrganizationService, OrganizationService>();
builder.Services.AddScoped<OrganizationActivityService>();
builder.Services.AddHostedService<OrganizationActivityCleanup>();
builder.Services.AddScoped<IOrganizationRoleService, OrganizationRoleService>();
builder.Services.AddScoped<HexoraITApi.Application.DataTransfer.OrganizationArchiveService>();
builder.Services.AddSingleton<HexoraITApi.Application.DataTransfer.ArchiveDownloadStore>();
builder.Services.AddScoped<IEmailSecretProtector, EmailSecretProtector>();
builder.Services.AddScoped<IEmailSender, SmtpEmailSender>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<IEmailSettingsService, EmailSettingsService>();
builder.Services.AddHostedService<ExpiryNotificationService>();
builder.Services.AddHostedService<MentionMailService>();
builder.Services.AddScoped<SecurityAuditLogger>();
builder.Services.AddSingleton<IpAccess>();
builder.Services.AddHostedService<AuditRetentionService>();
builder.Services.AddSingleton<SecurityAlerts>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<SecurityAlerts>());
builder.Services.AddScoped<ISecurityAuditLogger>(sp => sp.GetRequiredService<SecurityAuditLogger>());
builder.Services.AddScoped<ICurrentUserIdProvider, HttpCurrentUserIdProvider>();
builder.Services.AddScoped<ICurrentUserContext, DbCurrentUserContext>();
builder.Services.Configure<AuditRepositoryOptions>(builder.Configuration.GetSection("AuditRepository"));
builder.Services.AddSingleton<AuditObjectStore>();
builder.Services.AddSingleton<AuditSessionCache>();
builder.Services.AddScoped<AuditKeys>();
builder.Services.AddScoped<AuditSessions>();
builder.Services.AddScoped<AuditMaterials>();
builder.Services.AddHostedService<AuditRepositoryCleanup>();
builder.Services.Configure<AuditShareOptions>(builder.Configuration.GetSection("AuditSharing"));
builder.Services.AddSingleton<AuditSharePolicy>();
builder.Services.AddScoped<AuditShares>();
builder.Services.Configure<AuditJournalOptions>(builder.Configuration.GetSection("AuditJournal"));
builder.Services.AddScoped<AuditJournal>();
builder.Services.AddHostedService<AuditJournalRetention>();

builder.Services.Configure<AppSettings>(
    builder.Configuration.GetSection("AppSettings"));

builder.Services.AddScoped<GitHubVersionService>();
builder.Services.AddHttpClient<GitHubVersionService>(client =>
{
    client.DefaultRequestHeaders.UserAgent.ParseAdd("HexoraIT");
});

builder.Services.AddMemoryCache();
builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        context.ProblemDetails.Extensions["traceId"] =
            Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;
    };
});
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    var trustedProxyAddresses = builder.Configuration
        .GetSection("ReverseProxy:KnownProxies")
        .Get<string[]>() ?? [];
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = builder.Configuration.GetValue<int?>("ReverseProxy:ForwardLimit") ?? 1;
    if (options.ForwardLimit < 1 || options.ForwardLimit > 10) throw new InvalidOperationException("ReverseProxy:ForwardLimit must be between 1 and 10.");
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    // An empty trust list means trust nobody, not everybody.
    if (trustedProxyAddresses.Length == 0 && !(builder.Configuration.GetSection("ReverseProxy:KnownNetworks").Get<string[]>() ?? []).Any())
        options.ForwardedHeaders = ForwardedHeaders.None;
    foreach (var network in builder.Configuration.GetSection("ReverseProxy:KnownNetworks").Get<string[]>() ?? [])
    {
        if (!System.Net.IPNetwork.TryParse(network, out var parsed) || parsed.PrefixLength == 0)
            throw new InvalidOperationException("ReverseProxy:KnownNetworks must contain specific valid CIDR networks.");
        options.KnownIPNetworks.Add(parsed);
    }
    foreach (var configuredAddress in trustedProxyAddresses)
    {
        if (!IPAddress.TryParse(configuredAddress, out var address))
            throw new InvalidOperationException($"ReverseProxy:KnownProxies contains invalid IP address '{configuredAddress}'.");

        options.KnownProxies.Add(address);
    }
});
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy("data-transfer", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub)?.Value ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 12, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.AddPolicy("documentation-export", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub)?.Value ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 4, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.AddPolicy("client-audit", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("authentication", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.MapInboundClaims = false;
        var jwt = builder.Configuration.GetSection("Jwt");
        var jwtSigningKey = jwt["SigningKey"]!;

        opt.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt["Issuer"],
            ValidAudience = jwt["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSigningKey))
        };
        opt.Events = new JwtBearerEvents
        {
            OnAuthenticationFailed = context =>
            {
                context.HttpContext.RequestServices.GetRequiredService<SecurityAuditLogger>().Events.Add(new()
                { EventType = "token_validation_failed", Severity = "warning", Signal = "invalid_or_expired_token" });
                return Task.CompletedTask;
            },
            OnTokenValidated = async context =>
            {
                var subject = context.Principal?.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub)?.Value;
                var stampValue = context.Principal?.FindFirst("security_stamp")?.Value;
                var roleValue = context.Principal?.FindFirst("sys_role")?.Value;
                if (!Guid.TryParse(subject, out var userId) || !Guid.TryParse(stampValue, out var securityStamp))
                {
                    context.Fail("The access token is missing required session claims.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var currentUser = await db.Users.AsNoTracking()
                    .Where(user => user.Id == userId)
                    .Select(user => new { user.IsActive, user.IsBlocked, user.SystemRole, user.SecurityStamp })
                    .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                var revoked = Guid.TryParse(context.Principal?.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Jti)?.Value, out var loginId) &&
                    await db.AuditRevokedLogins.AnyAsync(r => r.Id == loginId, context.HttpContext.RequestAborted);

                if (revoked || currentUser is null || !currentUser.IsActive || currentUser.IsBlocked ||
                    currentUser.SecurityStamp != securityStamp ||
                    !string.Equals(currentUser.SystemRole.ToString(), roleValue, StringComparison.Ordinal))
                {
                    context.Fail("The access token is no longer valid.");
                }
            }
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminOnly", policy => policy.RequireClaim("sys_role", nameof(SystemRole.Admin)));
});

var appSettings =
    builder.Configuration
        .GetSection("AppSettings")
        .Get<AppSettings>();

if (appSettings?.AllowOrigins is null || appSettings.AllowOrigins.Length == 0)
{
    throw new InvalidOperationException(
        "No CORS origins configured.");
}

builder.Services.AddCors(opt =>
{
    opt.AddPolicy("Frontend", p => p
        .WithOrigins(appSettings.AllowOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .WithExposedHeaders("X-Total-Count", "X-Page", "X-Page-Size", "X-Result-Capped", "ETag")
        .AllowCredentials());
});

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options => options.SwaggerDoc("v2", new()
{
    Title = "HexoraIT API",
    Version = "2.0.0",
    Description = "HexoraIT v2 API contract"
}));

var app = builder.Build();
ValidateStartupConfiguration(app.Configuration);

if (checkDataProtection)
{
    await using (app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var result = await DataProtectionCheck.RunAsync(scope.ServiceProvider);
        Console.WriteLine($"Vault entries checked: {result.Vault.Checked}; unreadable: {result.Vault.Unreadable}.");
        Console.WriteLine($"SMTP secrets checked: {result.Smtp.Checked}; unreadable: {result.Smtp.Unreadable}.");
        Environment.ExitCode = result.Vault.Unreadable == 0 && result.Smtp.Unreadable == 0 ? 0 : 1;
    }

    return;
}

app.Use(async (context, next) =>
{
    context.Items["AuditPeerIp"] = AuditCapture.Address(context.Connection.RemoteIpAddress);
    await next();
});
app.UseForwardedHeaders();
app.Use(AuditCapture.InvokeAsync);
app.Use(app.Services.GetRequiredService<IpAccess>().InvokeAsync);
app.Use(AuditJournalCapture.InvokeAsync);

using (var scope = app.Services.CreateScope())
{
    var initializer = scope.ServiceProvider.GetRequiredService<IAppInitializer>();
    await initializer.InitializeAsync();
}

if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Testing"))
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseExceptionHandler();
app.UseStatusCodePages();

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Correlation-ID"] = context.TraceIdentifier;
    context.Response.OnStarting(() =>
    {
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers["Referrer-Policy"] = "no-referrer";
        context.Response.Headers["X-Frame-Options"] = "DENY";
        context.Response.Headers["Cache-Control"] = "no-store";
        if (!app.Environment.IsDevelopment())
        {
            context.Response.Headers["Content-Security-Policy"] =
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
        }

        return Task.CompletedTask;
    });
    await next();
});

if (!app.Environment.IsDevelopment())
    app.UseHsts();

app.UseHttpsRedirection();
app.UseCors("Frontend");
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();
app.MapVersionEndpoints();
app.MapAuthEndpoints();
app.MapAssetEndpoints();
app.MapContactEndpoints();
app.MapGroupEndpoints();
app.MapIncidentEndpoints();
app.MapInventoryEndpoints();
app.MapKnowledgeEndpoints();
app.MapLicenseEndpoints();
app.MapOperationEndpoints();
app.MapPlanEndpoints();
app.MapProjectEndpoints();
app.MapWorkTaskEndpoints();
app.MapDiscussions();
app.MapSubnetEndpoints();
app.MapRecordOrderEndpoints();
app.MapPrivateNoteEndpoints();
app.MapDashboardLayoutEndpoints();
app.MapPasswordEndpoints();
app.MapContractEndpoints();
app.MapWarrantyEndpoints();
app.MapFileExplorerEndpoints();
app.MapClientReportEndpoints();
app.MapAdminEndpoints();
app.MapAuditEndpoints();
app.MapOrganizationEndpoints();
app.MapOrganizationActivityEndpoints();
app.MapOrganizationAuditEndpoints();
app.MapAuditRepositoryEndpoints();
app.MapPublicAuditEndpoints();
app.MapAuditJournalEndpoints();
app.MapDocumentationEndpoints();
app.MapDataTransferEndpoints();
app.MapOrganizationRoleEndpoints();
app.MapEmailSettingsEndpoints();

app.Run();

static void ValidateStartupConfiguration(IConfiguration configuration)
{
    if (string.IsNullOrWhiteSpace(configuration.GetConnectionString("Default")))
        throw new InvalidOperationException("ConnectionStrings:Default is not configured.");

    var jwt = configuration.GetSection("Jwt");
    if (string.IsNullOrWhiteSpace(jwt["Issuer"]) || string.IsNullOrWhiteSpace(jwt["Audience"]))
        throw new InvalidOperationException("Jwt:Issuer and Jwt:Audience must be configured.");

    var signingKey = jwt["SigningKey"];
    if (string.IsNullOrWhiteSpace(signingKey) || Encoding.UTF8.GetByteCount(signingKey) < 32)
        throw new InvalidOperationException("Jwt:SigningKey must be configured with at least 32 bytes of secret material.");

    var publicUrl = configuration["AppSettings:PublicUrl"];
    if (!Uri.TryCreate(publicUrl, UriKind.Absolute, out var parsedPublicUrl) ||
        parsedPublicUrl.Scheme is not ("http" or "https"))
        throw new InvalidOperationException("AppSettings:PublicUrl must be an absolute HTTP(S) URL.");
}

public partial class Program;
