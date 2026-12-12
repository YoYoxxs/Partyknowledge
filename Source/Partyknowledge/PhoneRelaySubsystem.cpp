#include "PhoneRelaySubsystem.h"

#include "Containers/Ticker.h"
#include "Dom/JsonObject.h"
#include "IWebSocket.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "WebSocketsModule.h"

DEFINE_LOG_CATEGORY_STATIC(LogPhoneRelay, Log, All);

namespace
{
	const FName OnRoomReadyName(TEXT("OnRoomReady"));
	const FName OnPhoneJoinedName(TEXT("OnPhoneJoined"));
	const FName OnPhoneMessageName(TEXT("OnPhoneMessage"));
	const FName OnPhoneLeftName(TEXT("OnPhoneLeft"));
	const FName OnRelayErrorName(TEXT("OnRelayError"));

	// Keeps the host connection alive through proxies while nobody is talking.
	constexpr float KeepAliveSeconds = 25.f;
}

void UPhoneRelaySubsystem::Deinitialize()
{
	CloseRoom();
	Super::Deinitialize();
}

void UPhoneRelaySubsystem::OpenRoom(const FString& RelayUrl, UObject* InListener)
{
	Listener = InListener;

	FString Url = RelayUrl.TrimStartAndEnd();
	while (Url.EndsWith(TEXT("/")))
	{
		Url.LeftChopInline(1);
	}

	if (Url.IsEmpty())
	{
		NotifyListener(OnRelayErrorName, {}, {{TEXT("Message"), TEXT("No relay address set (RelayUrl in DA_MatchRules). Phones are off.")}});
		return;
	}

	// Same room still open (for example after Play Again): hand it to the new listener.
	if (Socket.IsValid() && Socket->IsConnected() && Url == RelayBaseUrl && !RoomCode.IsEmpty())
	{
		NotifyListener(OnRoomReadyName, {}, {{TEXT("Code"), RoomCode}, {TEXT("JoinUrl"), GetJoinUrl()}});
		for (const TPair<int32, FPhoneInfo>& Phone : Phones)
		{
			NotifyListener(OnPhoneJoinedName,
				{{TEXT("PhoneId"), Phone.Key}},
				{{TEXT("PlayerName"), Phone.Value.Name}, {TEXT("Color"), Phone.Value.Color}},
				{{TEXT("bRejoin"), true}});
		}
		return;
	}

	CloseRoom();
	RelayBaseUrl = Url;

	FWebSocketsModule& WebSockets = FModuleManager::LoadModuleChecked<FWebSocketsModule>(TEXT("WebSockets"));
	Socket = WebSockets.CreateWebSocket(RelayBaseUrl + TEXT("/host"));

	TWeakObjectPtr<UPhoneRelaySubsystem> WeakThis(this);

	Socket->OnConnectionError().AddLambda([WeakThis](const FString& Error)
	{
		if (UPhoneRelaySubsystem* Self = WeakThis.Get())
		{
			UE_LOG(LogPhoneRelay, Warning, TEXT("Could not reach the relay: %s"), *Error);
			Self->RoomCode.Empty();
			Self->Phones.Empty();
			Self->NotifyListener(OnRelayErrorName, {}, {{TEXT("Message"), FString::Printf(TEXT("Could not reach the phone relay: %s"), *Error)}});
		}
	});

	Socket->OnClosed().AddLambda([WeakThis](int32 StatusCode, const FString& Reason, bool bWasClean)
	{
		if (UPhoneRelaySubsystem* Self = WeakThis.Get())
		{
			UE_LOG(LogPhoneRelay, Warning, TEXT("Relay closed the room (%d %s)"), StatusCode, *Reason);
			Self->RoomCode.Empty();
			Self->Phones.Empty();
			Self->NotifyListener(OnRelayErrorName, {}, {{TEXT("Message"), FString::Printf(TEXT("The phone relay closed the room (%d)."), StatusCode)}});
		}
	});

	Socket->OnMessage().AddLambda([WeakThis](const FString& Message)
	{
		if (UPhoneRelaySubsystem* Self = WeakThis.Get())
		{
			Self->HandleMessage(Message);
		}
	});

	UE_LOG(LogPhoneRelay, Log, TEXT("Opening a room on %s"), *RelayBaseUrl);
	Socket->Connect();

	if (!KeepAliveHandle.IsValid())
	{
		KeepAliveHandle = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateWeakLambda(this, [this](float)
		{
			if (Socket.IsValid() && Socket->IsConnected())
			{
				Socket->Send(TEXT("{\"op\":\"ping\"}"));
			}
			return true;
		}), KeepAliveSeconds);
	}
}

void UPhoneRelaySubsystem::CloseRoom()
{
	if (KeepAliveHandle.IsValid())
	{
		FTSTicker::GetCoreTicker().RemoveTicker(KeepAliveHandle);
		KeepAliveHandle.Reset();
	}

	if (Socket.IsValid())
	{
		// Closing on purpose: no error callbacks.
		Socket->OnConnectionError().Clear();
		Socket->OnClosed().Clear();
		Socket->OnMessage().Clear();
		if (Socket->IsConnected())
		{
			Socket->Close();
		}
		Socket.Reset();
	}

	RoomCode.Empty();
	Phones.Empty();
}

void UPhoneRelaySubsystem::SendToPhone(int32 PhoneId, const FString& Type, int32 Value, const FString& Text)
{
	TSharedRef<FJsonObject> Object = MakeShared<FJsonObject>();
	Object->SetStringField(TEXT("op"), TEXT("send"));
	Object->SetNumberField(TEXT("id"), PhoneId);
	Object->SetStringField(TEXT("t"), Type);
	Object->SetNumberField(TEXT("v"), Value);
	Object->SetStringField(TEXT("s"), Text);
	SendJson(Object);
}

void UPhoneRelaySubsystem::SendToAllPhones(const FString& Type, int32 Value, const FString& Text)
{
	SendToPhone(0, Type, Value, Text);
}

bool UPhoneRelaySubsystem::IsRoomOpen() const
{
	return Socket.IsValid() && Socket->IsConnected() && !RoomCode.IsEmpty();
}

FString UPhoneRelaySubsystem::GetJoinUrl() const
{
	FString Web = RelayBaseUrl;
	if (Web.StartsWith(TEXT("wss://")))
	{
		Web = TEXT("https://") + Web.RightChop(6);
	}
	else if (Web.StartsWith(TEXT("ws://")))
	{
		Web = TEXT("http://") + Web.RightChop(5);
	}
	return RoomCode.IsEmpty() ? Web : FString::Printf(TEXT("%s/?code=%s"), *Web, *RoomCode);
}

void UPhoneRelaySubsystem::SendJson(const TSharedRef<FJsonObject>& Object)
{
	if (!Socket.IsValid() || !Socket->IsConnected())
	{
		return;
	}

	FString Out;
	TSharedRef<TJsonWriter<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>> Writer = TJsonWriterFactory<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>::Create(&Out);
	FJsonSerializer::Serialize(Object, Writer);
	Socket->Send(Out);
}

void UPhoneRelaySubsystem::HandleMessage(const FString& Message)
{
	TSharedPtr<FJsonObject> Object;
	TSharedRef<TJsonReader<TCHAR>> Reader = TJsonReaderFactory<TCHAR>::Create(Message);
	if (!FJsonSerializer::Deserialize(Reader, Object) || !Object.IsValid())
	{
		return;
	}

	const FString Op = Object->GetStringField(TEXT("op"));

	if (Op == TEXT("room"))
	{
		RoomCode = Object->GetStringField(TEXT("code"));
		UE_LOG(LogPhoneRelay, Log, TEXT("Room %s is open: %s"), *RoomCode, *GetJoinUrl());
		NotifyListener(OnRoomReadyName, {}, {{TEXT("Code"), RoomCode}, {TEXT("JoinUrl"), GetJoinUrl()}});
	}
	else if (Op == TEXT("join"))
	{
		const int32 Id = static_cast<int32>(Object->GetNumberField(TEXT("id")));
		FPhoneInfo& Info = Phones.FindOrAdd(Id);
		Info.Name = Object->GetStringField(TEXT("name"));
		Info.Color = Object->GetStringField(TEXT("color"));
		bool bRejoin = false;
		Object->TryGetBoolField(TEXT("rejoin"), bRejoin);
		NotifyListener(OnPhoneJoinedName,
			{{TEXT("PhoneId"), Id}},
			{{TEXT("PlayerName"), Info.Name}, {TEXT("Color"), Info.Color}},
			{{TEXT("bRejoin"), bRejoin}});
	}
	else if (Op == TEXT("leave"))
	{
		const int32 Id = static_cast<int32>(Object->GetNumberField(TEXT("id")));
		Phones.Remove(Id);
		NotifyListener(OnPhoneLeftName, {{TEXT("PhoneId"), Id}}, {});
	}
	else if (Op == TEXT("msg"))
	{
		NotifyListener(OnPhoneMessageName,
			{{TEXT("PhoneId"), static_cast<int32>(Object->GetNumberField(TEXT("id")))}, {TEXT("Value"), static_cast<int32>(Object->GetNumberField(TEXT("v")))}},
			{{TEXT("Type"), Object->GetStringField(TEXT("t"))}, {TEXT("Text"), Object->GetStringField(TEXT("s"))}});
	}
}

void UPhoneRelaySubsystem::NotifyListener(FName FunctionName, const TMap<FName, int32>& Ints, const TMap<FName, FString>& Strings, const TMap<FName, bool>& Bools)
{
	UObject* Target = Listener.Get();
	if (!Target)
	{
		return;
	}

	UFunction* Function = Target->FindFunction(FunctionName);
	if (!Function)
	{
		return;
	}

	// Only the parameters live in this buffer; ProcessEvent sets up the function's locals itself.
	uint8* Params = static_cast<uint8*>(FMemory::Malloc(FMath::Max<int32>(Function->ParmsSize, 1), Function->GetMinAlignment()));
	FMemory::Memzero(Params, Function->ParmsSize);

	for (TFieldIterator<FProperty> It(Function); It && It->HasAnyPropertyFlags(CPF_Parm); ++It)
	{
		FProperty* Property = *It;
		Property->InitializeValue_InContainer(Params);

		if (FIntProperty* IntProperty = CastField<FIntProperty>(Property))
		{
			if (const int32* Value = Ints.Find(Property->GetFName()))
			{
				IntProperty->SetPropertyValue_InContainer(Params, *Value);
			}
		}
		else if (FStrProperty* StrProperty = CastField<FStrProperty>(Property))
		{
			if (const FString* Value = Strings.Find(Property->GetFName()))
			{
				StrProperty->SetPropertyValue_InContainer(Params, *Value);
			}
		}
		else if (FBoolProperty* BoolProperty = CastField<FBoolProperty>(Property))
		{
			if (const bool* Value = Bools.Find(Property->GetFName()))
			{
				BoolProperty->SetPropertyValue_InContainer(Params, *Value);
			}
		}
	}

	Target->ProcessEvent(Function, Params);

	for (TFieldIterator<FProperty> It(Function); It && It->HasAnyPropertyFlags(CPF_Parm); ++It)
	{
		It->DestroyValue_InContainer(Params);
	}
	FMemory::Free(Params);
}
