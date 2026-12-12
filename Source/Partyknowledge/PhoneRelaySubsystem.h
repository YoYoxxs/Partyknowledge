#pragma once

#include "CoreMinimal.h"
#include "Containers/Ticker.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "PhoneRelaySubsystem.generated.h"

class IWebSocket;

/**
 * Links the game to the phone relay server (Relay/ in the repo).
 *
 * The game opens one room per session; phones join it from a web page with the room code.
 * The subsystem lives in the GameInstance, so the room and the phones survive a level reload (Play Again).
 *
 * Instead of Blueprint delegates, the subsystem calls plain functions by name on a "listener" object
 * (BP_GameMode). Each one is optional; a missing function is skipped:
 *   OnRoomReady(Code: String, JoinUrl: String)
 *   OnPhoneJoined(PhoneId: Integer, PlayerName: String, Color: String, bRejoin: Boolean)
 *   OnPhoneMessage(PhoneId: Integer, Type: String, Value: Integer, Text: String)
 *   OnPhoneLeft(PhoneId: Integer)
 *   OnRelayError(Message: String)
 */
UCLASS()
class PARTYKNOWLEDGE_API UPhoneRelaySubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Deinitialize() override;

	/**
	 * Opens a room on the relay, or keeps the open one.
	 * @param RelayUrl  e.g. "wss://partyknowledge-relay.example.workers.dev" or "ws://127.0.0.1:8787" for a local test.
	 * @param Listener  object that gets the OnRoomReady / OnPhoneJoined / ... calls (usually self in BP_GameMode).
	 * If the room is already open, the listener gets OnRoomReady and one OnPhoneJoined (bRejoin true) per connected phone.
	 */
	UFUNCTION(BlueprintCallable, Category = "Phone Relay")
	void OpenRoom(const FString& RelayUrl, UObject* Listener);

	/** Closes the room; every phone is told the game closed. */
	UFUNCTION(BlueprintCallable, Category = "Phone Relay")
	void CloseRoom();

	/** Sends a message to one phone. PhoneId 0 sends it to every phone. */
	UFUNCTION(BlueprintCallable, Category = "Phone Relay")
	void SendToPhone(int32 PhoneId, const FString& Type, int32 Value, const FString& Text);

	/** Sends a message to every phone. */
	UFUNCTION(BlueprintCallable, Category = "Phone Relay")
	void SendToAllPhones(const FString& Type, int32 Value, const FString& Text);

	UFUNCTION(BlueprintPure, Category = "Phone Relay")
	bool IsRoomOpen() const;

	UFUNCTION(BlueprintPure, Category = "Phone Relay")
	FString GetRoomCode() const { return RoomCode; }

	/** The address phones open, with the room code filled in. */
	UFUNCTION(BlueprintPure, Category = "Phone Relay")
	FString GetJoinUrl() const;

	/** Phones in the room right now. */
	UFUNCTION(BlueprintPure, Category = "Phone Relay")
	int32 GetPhoneCount() const { return Phones.Num(); }

private:
	struct FPhoneInfo
	{
		FString Name;
		FString Color;
	};

	void HandleMessage(const FString& Message);
	void NotifyListener(FName FunctionName, const TMap<FName, int32>& Ints, const TMap<FName, FString>& Strings, const TMap<FName, bool>& Bools = {});
	void SendJson(const TSharedRef<class FJsonObject>& Object);

	TSharedPtr<IWebSocket> Socket;
	FTSTicker::FDelegateHandle KeepAliveHandle;
	TWeakObjectPtr<UObject> Listener;
	FString RelayBaseUrl;
	FString RoomCode;
	TMap<int32, FPhoneInfo> Phones;
};
