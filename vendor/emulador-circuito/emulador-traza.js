/*! emulador-traza 0.1.0+b419841 (2026-12-01) · Emulador (MIT) · grabaciones de SEGGER SystemView (.SVDat) y su análisis, sin DOM · UMD, global EmuladorTraza.
 * Tablas de la API: SYSVIEW_FreeRTOS.txt y SEGGER_SYSVIEW_FreeRTOS.h (SEGGER, BSD de 1 cláusula), SYSVIEW_Zephyr.txt (Zephyr, Apache-2.0). */
(function(b,q){typeof exports=="object"&&typeof module<"u"?q(exports):typeof define=="function"&&define.amd?define(["exports"],q):(b=typeof globalThis<"u"?globalThis:b||self,q(b.EmuladorTraza={}))})(this,function(b){"use strict";var ot=Object.defineProperty;var nt=(b,q,oe)=>q in b?ot(b,q,{enumerable:!0,configurable:!0,writable:!0,value:oe}):b[q]=oe;var $e=(b,q,oe)=>nt(b,typeof q!="symbol"?q+"":q,oe);const q=`128 vTaskAllocateMPURegions xTask=%t pxRegions=%u
33 vTaskDelete xTaskToDelete=%t
34 vTaskDelay xTicksToDelay=%u
35 vTaskDelayUntil
129 uxTaskPriorityGet xTask=%t
56 uxTaskPriorityGetFromISR xTask=%t
130 eTaskGetState xTask=%t
55 vTaskPrioritySet xTask=%t uxNewPriority=%u
36 vTaskSuspend xTaskToSuspend=%t
40 vTaskResume xTaskToResume=%t
43 xTaskResumeFromISR xTaskToResume=%t
131 vTaskStartScheduler
132 vTaskEndScheduler
133 vTaskSuspendAll
134 xTaskResumeAll
135 xTaskGetTickCount
57 xTaskGetTickCountFromISR
136 uxTaskGetNumberOfTasks
137 pcTaskGetName xTaskToQuery=%t
138 uxTaskGetStackHighWaterMark xTask=%t
139 vTaskSetApplicationTaskTag xTask=%t pxHookFunction=%u
140 xTaskGetApplicationTaskTag xTask=%t
141 vTaskSetThreadLocalStoragePointer xTaskToSet=%T xIndex=%u pvValue=%u
142 pvTaskGetThreadLocalStoragePointer xTaskToQuery=%T xIndex=%u
143 xTaskCallApplicationTaskHook xTask=%T pvParameter=%u
144 xTaskGetIdleTaskHandle
145 uxTaskGetSystemState pxTaskStatusArray=%u uxArraySize=%u pulTotalRunTime=%u
146 vTaskList pcWriteBuffer=%u
147 vTaskGetRunTimeStats pcWriteBuffer=%u
44 xTaskGenericNotify xTaskToNotify=%t ulValue=%u eAction=%u pulPreviousNotificationValue=%u
45 xTaskGenericNotifyFromISR xTaskToNotify=%t ulValue=%u eAction=%u pulPreviousNotificationValue=%u pxHigherPriorityTaskWoken=%u
46 xTaskNotifyWait ulBitsToClearOnEntry=%u ulBitsToClearOnExit=%u pulNotificationValue=%u xTicksToWait=%u
38 vTaskNotifyGiveFromISR xTaskToNotify=%t pxHigherPriorityTaskWoken=%u
37 ulTaskNotifyTake xClearCountOnExit=%u xTicksToWait=%u
148 xTaskNotifyStateClear xTask=%t
149 xTaskGetCurrentTaskHandle
150 vTaskSetTimeOutState pxTimeOut=%u
151 xTaskCheckForTimeOut pxTimeOut=%u pxTicksToWait=%u
152 vTaskMissedYield
153 xTaskGetSchedulerState
39 vTaskPriorityInherit pxMutexHolder=%p
42 xTaskPriorityDisinherit pxMutexHolder=%p
154 xTaskGenericCreate pxTaskCode=%u pcName=%u usStackDepth=%u pvParameters=%u uxPriority=%u pxCreatedTask=%u puxStackBuffer=%u xRegions=%u
155 uxTaskGetTaskNumber xTask=%u
156 vTaskSetTaskNumber xTask=%u uxHandle=%u
41 vTaskStepTick xTicksToJump=%u
157 eTaskConfirmSleepModeStatus
158 xTimerCreate pcTimerName=%u xTimerPeriodInTicks=%u uxAutoReload=%u pvTimerID=%u pxCallbackFunction=%u
159 pvTimerGetTimerID xTimer=%u
160 vTimerSetTimerID xTimer=%u pvNewID=%u
161 xTimerIsTimerActive xTimer=%u
162 xTimerGetTimerDaemonTaskHandle
163 xTimerPendFunctionCallFromISR xFunctionToPend=%u pvParameter1=%u ulParameter2=%u pxHigherPriorityTaskWoken=%u
164 xTimerPendFunctionCall xFunctionToPend=%u pvParameter1=%u ulParameter2=%u xTicksToWait=%u
165 pcTimerGetName xTimer=%u
166 xTimerCreateTimerTask
167 xTimerGenericCommand xTimer=%u xCommandID=%u xOptionalValue=%u pxHigherPriorityTaskWoken=%u xTicksToWait=%u
53 xQueueGenericSend xQueue=%I pvItemToQueue=%p xTicksToWait=%u xCopyPosition=%u
50 xQueuePeekFromISR xQueue=%I pvBuffer=%p
49 xQueueGenericReceive xQueue=%I pvBuffer=%p xTicksToWait=%u xJustPeek=%u
168 uxQueueMessagesWaiting xQueue=%I
169 uxQueueSpacesAvailable xQueue=%I
48 vQueueDelete xQueue=%I
54 xQueueGenericSendFromISR xQueue=%I pvItemToQueue=%p pxHigherPriorityTaskWoken=%u xCopyPosition=%u
61 xQueueGiveFromISR xQueue=%I pxHigherPriorityTaskWoken=%u
51 xQueueReceiveFromISR xQueue=%I pvBuffer=%p pxHigherPriorityTaskWoken=%u
62 xQueueIsQueueEmptyFromISR xQueue=%I
63 xQueueIsQueueFullFromISR xQueue=%I
170 uxQueueMessagesWaitingFromISR xQueue=%I
171 xQueueAltGenericSend xQueue=%I pvItemToQueue=%p xTicksToWait=%u xCopyPosition=%u
172 xQueueAltGenericReceive xQueue=%I pvBuffer=%p xTicksToWait=%u xJustPeeking=%u
173 xQueueCRSendFromISR xQueue=%I pvItemToQueue=%p xCoRoutinePreviouslyWoken=%u
174 xQueueCRReceiveFromISR xQueue=%I pvBuffer=%p pxTaskWoken=%u
175 xQueueCRSend xQueue=%I pvItemToQueue=%p xTicksToWait=%u
176 xQueueCRReceive xQueue=%I pvBuffer=%p xTicksToWait=%u
177 xQueueCreateMutex ucQueueType=%u
178 xQueueCreateCountingSemaphore uxMaxCount=%u uxInitialCount=%u
179 xQueueGetMutexHolder xSemaphore=%u
180 xQueueTakeMutexRecursive xMutex=%u xTicksToWait=%u
181 xQueueGiveMutexRecursive pxMutex=%u
52 vQueueAddToRegistry xQueue=%I pcName=%u
182 vQueueUnregisterQueue xQueue=%I
47 xQueueGenericCreate uxQueueLength=%u uxItemSize=%u ucQueueType=%u
183 xQueueCreateSet uxEventQueueLength=%u
184 xQueueAddToSet xQueueOrSemaphore=%u xQueueSet=%u
185 xQueueRemoveFromSet xQueueOrSemaphore=%u xQueueSet=%u
186 xQueueSelectFromSet xQueueSet=%u xTicksToWait=%u
187 xQueueSelectFromSetFromISR xQueueSet=%u
188 xQueueGenericReset xQueue=%I xNewQueue=%u
189 vListInitialise pxList=%u
190 vListInitialiseItem pxItem=%u
191 vListInsert pxList=%u pxNewListItem=%u
192 vListInsertEnd pxList=%u pxNewListItem=%u
193 uxListRemove pxItemToRemove=%u
194 xEventGroupCreate
195 xEventGroupWaitBits xEventGroup=%u uxBitsToWaitFor=%u xClearOnExit=%u xWaitForAllBits=%u xTicksToWait=%u
196 xEventGroupClearBits xEventGroup=%u uxBitsToClear=%u
58 xEventGroupClearBitsFromISR xEventGroup=%u uxBitsToSet=%u
197 xEventGroupSetBits xEventGroup=%u uxBitsToSet=%u
59 xEventGroupSetBitsFromISR xEventGroup=%u uxBitsToSet=%u pxHigherPriorityTaskWoken=%u
198 xEventGroupSync xEventGroup=%u uxBitsToSet=%u uxBitsToWaitFor=%u xTicksToWait=%u
60 xEventGroupGetBitsFromISR xEventGroup=%u
199 vEventGroupDelete xEventGroup=%u
200 uxEventGroupGetNumber xEventGroup=%u
512 SYSVIEW_EXAMPLE_SEND_EVENT_START
513 SYSVIEW_EXAMPLE_SEND_EVENT_END evt_val=%u
514 SYSVIEW_EXAMPLE_WAIT_EVENT_START
515 SYSVIEW_EXAMPLE_WAIT_EVENT_END evt_val=%u`,oe=`150 xQueueGenericReset xQueue=%I xNewQueue=%u
151 xQueueGenericCreateStatic uxQueueLength=%u uxItemSize=%u pucQueueStorage=%I pxStaticQueue=%I ucQueueType=%u
152 xQueueGenericCreate uxQueueLength=%u uxItemSize=%u ucQueueType=%u
153 xQueueCreateMutex ucQueueType=%u
154 xQueueCreateMutexStatic ucQueueType=%u pxStaticQueue=%I
155 xQueueGetMutexHolder xSemaphore=%I
156 xQueueGetMutexHolderFromISR xSemaphore=%I
157 xQueueGiveMutexRecursive xMutex=%I
158 xQueueTakeMutexRecursive xMutex=%I xTicksToWait=%u
159 xQueueCreateCountingSemaphoreStatic uxMaxCount=%u uxInitialCount=%u pxStaticQueue=%I
160 xQueueCreateCountingSemaphore uxMaxCount=%u uxInitialCount=%u
161 xQueueGenericSend xQueue=%I pvItemToQueue=%I xTicksToWait=%u xCopyPosition=%u
162 xQueueGenericSendFromISR xQueue=%I pvItemToQueue=%I pxHigherPriorityTaskWoken=%I xCopyPosition=%u
163 xQueueGiveFromISR xQueue=%I pxHigherPriorityTaskWoken=%I
164 xQueueReceive xQueue=%I pvBuffer=%I xTicksToWait=%u
165 xQueueSemaphoreTake xQueue=%I xTicksToWait=%u
166 xQueuePeek xQueue=%I pvBuffer=%I xTicksToWait=%u
167 xQueueReceiveFromISR xQueue=%I pvBuffer=%I pxHigherPriorityTaskWoken=%u
168 xQueuePeekFromISR xQueue=%I pvBuffer=%I
169 uxQueueMessagesWaiting xQueue=%I
170 uxQueueSpacesAvailable xQueue=%I
171 uxQueueMessagesWaitingFromISR xQueue=%I
172 vQueueDelete xQueue=%I
173 uxQueueGetQueueNumber xQueue=%I
174 vQueueSetQueueNumber xQueue=%I uxQueueNumber=%u
175 ucQueueGetQueueType xQueue=%I
176 xQueueIsQueueEmptyFromISR xQueue=%I
177 xQueueIsQueueFullFromISR xQueue=%I
178 xQueueCRSend xQueue=%I pvItemToQueue=%I xTicksToWait=%u
179 xQueueCRReceive xQueue=%I pvBuffer=%I xTicksToWait=%u
180 xQueueCRSendFromISR xQueue=%I pvItemToQueue=%I xCoRoutinePreviouslyWoken=%u
181 xQueueCRReceiveFromISR xQueue=%I pvBuffer=%I pxCoRoutineWoken=%u
182 vQueueAddToRegistry xQueue=%I pcQueueName=%I
183 pcQueueGetName xQueue=%I
184 vQueueUnregisterQueue xQueue=%I
185 vQueueWaitForMessageRestricted xQueue=%I xTicksToWait=%u xWaitIndefinitely=%u
186 xQueueCreateSet uxEventQueueLength=%u
187 xQueueAddToSet xQueueOrSemaphore=%I xQueueSet=%I
188 xQueueRemoveFromSet xQueueOrSemaphore=%I xQueueSet=%I
189 xQueueSelectFromSet xQueueSet=%I xTicksToWait=%u
190 xQueueSelectFromSetFromISR xQueueSet=%I
191 xTaskCreateStatic pxTaskCode=%I pcName=%I ulStackDepth=%u pvParameters=%I uxPriority=%u puxStackBuffer=%I pxTaskBuffer=%t
192 xTaskCreateRestrictedStatic pxTaskDefinition=%t pxCreatedTask=%t
193 xTaskCreateRestricted pxTaskDefinition=%t pxCreatedTask=%t
194 xTaskCreate pxTaskCode=%I pcName=%I usStackDepth=%u pvParameters=%I uxPriority=%u pxCreatedTask=%t
195 vTaskDelete xTaskToDelete=%t
196 xTaskDelayUntil pxPreviousWakeTime=%I xTimeIncrement=%u
197 vTaskDelay xTicksToDelay=%u
198 eTaskGetState xTask=%t
199 uxTaskPriorityGet xTask=%t
200 uxTaskPriorityGetFromISR xTask=%t
201 vTaskPrioritySet xTask=%t uxNewPriority=%u
202 vTaskSuspend xTaskToSuspend=%t
203 vTaskResume xTaskToResume=%t
204 xTaskResumeFromISR xTaskToResume=%t
205 vTaskStartScheduler
206 vTaskEndScheduler
207 vTaskSuspendAll
208 xTaskResumeAll
209 xTaskGetTickCount
210 xTaskGetTickCountFromISR
211 uxTaskGetNumberOfTasks
212 pcTaskGetName xTaskToQuery=%t
213 xTaskGetHandle pcNameToQuery=%I
214 uxTaskGetSystemState pxTaskStatusArray=%t uxArraySize=%u pulTotalRunTime=%I
215 xTaskGetIdleTaskHandle
216 vTaskStepTick xTicksToJump=%u
217 xTaskCatchUpTicks xTicksToCatchUp=%u
218 xTaskAbortDelay xTask=%t
219 xTaskIncrementTick
220 vTaskSetApplicationTaskTag xTask=%t pxHookFunction=%I
221 xTaskGetApplicationTaskTag xTask=%t
222 xTaskGetApplicationTaskTagFromISR xTask=%t
223 xTaskCallApplicationTaskHook xTask=%t pvParameter=%I
225 vTaskPlaceOnEventList pxEventList=%I xTicksToWait=%u
226 vTaskPlaceOnUnorderedEventList pxEventList=%I xItemValue=%u xTicksToWait=%u
227 vTaskPlaceOnEventListRestricted pxEventList=%I xTicksToWait=%u xWaitIndefinitely=%u
228 xTaskRemoveFromEventList pxEventList=%I
229 vTaskRemoveFromUnorderedEventList pxEventListItem=%I xItemValue=%u
230 vTaskSetTimeOutState pxTimeOut=%I
231 vTaskInternalSetTimeOutState pxTimeOut=%I
232 xTaskCheckForTimeOut pxTimeOut=%I pxTicksToWait=%I
233 vTaskMissedYield
234 uxTaskGetTaskNumber xTask=%t
235 vTaskSetTaskNumber xTask=%t uxHandle=%u
236 eTaskConfirmSleepModeStatus
237 vTaskSetThreadLocalStoragePointer xTaskToSet=%t xIndex=%u pvValue=%I
238 pvTaskGetThreadLocalStoragePointer xTaskToQuery=%t xIndex=%u
239 vTaskAllocateMPURegions xTaskToModify=%t xRegions=%I
240 vTaskGetInfo xTask=%t pxTaskStatus=%t xGetFreeStackSpace=%u eState=%u
241 uxTaskGetStackHighWaterMark2 xTask=%t
242 uxTaskGetStackHighWaterMark xTask=%t
243 pxTaskGetStackStart xTask=%t
244 xTaskGetCurrentTaskHandle
245 xTaskGetSchedulerState
246 xTaskPriorityInherit pxMutexHolder=%t
247 xTaskPriorityDisinherit pxMutexHolder=%t
248 vTaskPriorityDisinheritAfterTimeout pxMutexHolder=%t uxHighestPriorityWaitingTask=%u
249 vTaskEnterCritical
250 vTaskExitCritical
251 vTaskList pcWriteBuffer=%I
252 vTaskGetRunTimeStats pcWriteBuffer=%I
253 uxTaskResetEventItemValue
254 pvTaskIncrementMutexHeldCount
255 ulTaskGenericNotifyTake uxIndexToWaitOn=%u xClearCountOnExit=%u xTicksToWait=%u
256 xTaskGenericNotifyWait uxIndexToWaitOn=%u ulBitsToClearOnEntry=%u ulBitsToClearOnExit=%u pulNotificationValue=%u xTicksToWait=%u
257 xTaskGenericNotify xTaskToNotify=%t uxIndexToNotify=%u ulValue=%u eAction=%u pulPreviousNotificationValue=%u
258 xTaskGenericNotifyFromISR xTaskToNotify=%t uxIndexToNotify=%u ulValue=%u eAction=%u pulPreviousNotificationValue=%I pxHigherPriorityTaskWoken=%I
259 vTaskGenericNotifyGiveFromISR xTaskToNotify=%t uxIndexToNotify=%u pxHigherPriorityTaskWoken=%I
260 xTaskGenericNotifyStateClear xTask=%t uxIndexToClear=%u
261 ulTaskGenericNotifyValueClear xTask=%t uxIndexToClear=%u ulBitsToClear=%u
262 ulTaskGetIdleRunTimeCounter
263 ulTaskGetIdleRunTimePercent
264 xTimerCreateTimerTask
265 xTimerCreate pcTimerName=%I xTimerPeriodInTicks=%u xAutoReload=%u pvTimerID=%I pxCallbackFunction=%I
266 xTimerCreateStatic pcTimerName=%I xTimerPeriodInTicks=%u xAutoReload=%u pvTimerID=%I pxCallbackFunction=%I pxTimerBuffer=%I
267 xTimerGenericCommand xTimer=%I xCommandID=%u xOptionalValue=%u pxHigherPriorityTaskWoken=%I xTicksToWait=%u
268 xTimerGetTimerDaemonTaskHandle
269 xTimerGetPeriod xTimer=%I
270 vTimerSetReloadMode xTimer=%I xAutoReload=%u
271 xTimerGetReloadMode xTimer=%I
272 xTimerGetExpiryTime xTimer=%I
273 pcTimerGetName xTimer=%I
274 xTimerIsTimerActive xTimer=%I
275 pvTimerGetTimerID xTimer=%I
276 vTimerSetTimerID xTimer=%I pvNewID=%I
277 xTimerPendFunctionCallFromISR xFunctionToPend=%I pvParameter1=%I ulParameter2=%u pxHigherPriorityTaskWoken=%I
278 xTimerPendFunctionCall xFunctionToPend=%I pvParameter1=%I ulParameter2=%u xTicksToWait=%u
279 uxTimerGetTimerNumber xTimer=%I
280 vTimerSetTimerNumber xTimer=%I uxTimerNumber=%u
281 vListInitialise pxList=%I
282 vListInitialiseItem pxItem=%I
283 vListInsertEnd pxList=%I pxNewListItem=%I
284 vListInsert pxList=%I pxNewListItem=%I
285 uxListRemove pxItemToRemove=%I
286 xCoRoutineCreate pxCoRoutineCode=%I uxPriority=%u uxIndex=%u
287 vCoRoutineAddToDelayedList xTicksToDelay=%u pxEventList=%I
288 vCoRoutineSchedule
289 xCoRoutineRemoveFromEventList pxEventList=%I
290 xEventGroupCreateStatic pxEventGroupBuffer=%I
291 xEventGroupCreate
292 xEventGroupSync xEventGroup=%I uxBitsToSet=%u uxBitsToWaitFor=%u xTicksToWait=%u
293 xEventGroupWaitBits xEventGroup=%I uxBitsToWaitFor=%u xClearOnExit=%u xWaitForAllBits=%u xTicksToWait=%u
294 xEventGroupClearBits xEventGroup=%I uxBitsToClear=%u
295 xEventGroupClearBitsFromISR xEventGroup=%I uxBitsToClear=%u
296 xEventGroupGetBitsFromISR xEventGroup=%I
297 xEventGroupSetBits xEventGroup=%I uxBitsToSet=%u
298 vEventGroupDelete xEventGroup=%I
299 vEventGroupSetBitsCallback pvEventGroup=%I ulBitsToSet=%u
300 vEventGroupClearBitsCallback pvEventGroup=%I ulBitsToClear=%u
301 xEventGroupSetBitsFromISR xEventGroup=%I uxBitsToSet=%u pxHigherPriorityTaskWoken=%I
302 uxEventGroupGetNumber xEventGroup=%I
303 vEventGroupSetNumber xEventGroup=%I uxEventGroupNumber=%u
304 xStreamBufferGenericCreate xBufferSizeBytes=%u xTriggerLevelBytes=%u xIsMessageBuffer=%u pxSendCompletedCallback=%I pxReceiveCompletedCallback=%I
305 xStreamBufferGenericCreateStatic xBufferSizeBytes=%u xTriggerLevelBytes=%u xIsMessageBuffer=%u pucStreamBufferStorageArea=%I pxStaticStreamBuffer=%I pxSendCompletedCallback=%I pxReceiveCompletedCallback=%I
306 vStreamBufferDelete xStreamBuffer=%I
307 xStreamBufferReset xStreamBuffer=%I
308 xStreamBufferSetTriggerLevel xStreamBuffer=%I xTriggerLevel=%u
309 xStreamBufferSpacesAvailable xStreamBuffer=%I
310 xStreamBufferBytesAvailable xStreamBuffer=%I
311 xStreamBufferSend xStreamBuffer=%I pvTxData=%I xDataLengthBytes=%u xTicksToWait=%u
312 xStreamBufferSendFromISR xStreamBuffer=%I pvTxData=%I xDataLengthBytes=%u pxHigherPriorityTaskWoken=%I
313 xStreamBufferReceive xStreamBuffer=%I pvRxData=%I xBufferLengthBytes=%u xTicksToWait=%u
314 xStreamBufferNextMessageLengthBytes xStreamBuffer=%I
315 xStreamBufferReceiveFromISR xStreamBuffer=%I pvRxData=%I xBufferLengthBytes=%u pxHigherPriorityTaskWoken=%I
316 xStreamBufferIsEmpty xStreamBuffer=%I
317 xStreamBufferIsFull xStreamBuffer=%I
318 xStreamBufferSendCompletedFromISR xStreamBuffer=%I pxHigherPriorityTaskWoken=%I
319 xStreamBufferReceiveCompletedFromISR xStreamBuffer=%I pxHigherPriorityTaskWoken=%I
320 uxStreamBufferGetStreamBufferNumber xStreamBuffer=%I
321 vStreamBufferSetStreamBufferNumber
322 ucStreamBufferGetStreamBufferType xStreamBuffer=%I
323 xTimerGenericCommandFromISR xTimer=%I xCommandID=%u xOptionalValue=%u pxHigherPriorityTaskWoken=%I xTicksToWait=%u
324 xTimerGenericCommandFromTask xTimer=%I xCommandID=%u xOptionalValue=%u pxHigherPriorityTaskWoken=%I xTicksToWait=%u
325 vTaskCoreAffinitySet xTask=%t uxCoreAffinityMask=%u
326 vTaskCoreAffinityGet xTask=%t
327 vTaskPreemptionDisable xTask=%t
328 vTaskPreemptionEnable xTask=%t
329 vTaskYieldWithinAPI
330 vTaskEnterCriticalFromISR
331 vTaskExitCriticalFromISR uxSavedInterruptStatus=%u
332 ulTaskGetRunTimeCounter xTask=%t`,Ue=`Option ReversePriority
NamedType Bool 0=false 1=true
NamedType TimeOut *="%u ticks" 0=TIMEOUT_NO_WAIT 4294967295=FOREVER
NamedType ErrCodePosix *=%i 0=ESUCCESS -1=EPERM -2=ENOENT -3=ESRCH -4=EINTR -5=EIO -6=ENXIO -7=E2BIG -8=ENOEXEC -9=EBADF -10=ECHILD -11=EAGAIN -12=ENOMEM -13=EACCES -14=EFAULT -15=ENOTEMPTY -16=EBUSY -17=EEXIST -18=EXDEV -19=ENODEV -20=ENOTDIR -21=EISDIR -22=EINVAL -23=ENFILE -24=EMFILE -25=ENOTTY -26=ENAMETOOLONG -27=EFBIG -28=ENOSPC -29=ESPIPE -30=EROFS -31=EMLINK -32=EPIPE -33=EDEADLK -34=ENOLCK -35=ENOTSUP -36=EMSGSIZE -72=ECANCELED -81=ERRMAX
NamedType ErrCodeMath *=%i 0=ESUCCESS -37=EDOM -38=ERANGE
NamedType ErrCodeNetArg *=%i 0=ESUCCESS -40=EDESTADDRREQ -41=EPROTOTYPE -42=ENOPROTOOPT -43=EPROTONOSUPPORT -44=ESOCKTNOSUPPORT -45=EOPNOTSUPP -46=EPFNOSUPPORT -47=EAFNOSUPPORT -48=EADDRINUSE -49=EADDRNOTAVAIL -50=ENOTSOCK
NamedType ErrCodeNetOps *=%i 0=ESUCCESS -51=ENETUNREACH -52=ENETRESET -53=ECONNABORTED -54=ECONNRESET -55=ENOBUFS -56=EISCONN -57=ENOTCONN -58=ESHUTDOWN -59=ETOOMANYREFS -60=ETIMEDOUT -61=ECONNREFUSED -62=ENETDOWN -63=ETXTBSY -64=ELOOP -65=EHOSTUNREACH -66=ENOTBLK -67=EHOSTDOWN
NamedType ErrCodeNetIO *=%i 0=ESUCCESS -68=EINPROGRESS -69=EALREADY -11=EWOULDBLOCK -71=ENOSYS
NamedType ErrCodeStream *=%i 0=ESUCCESS -74=ENOSR -75=ENOSTR -76=EPROTO -77=EBADMSG -78=ENODATA -79=ETIME -80=ENOMSG -138=EILSEQ
NamedType ErrCodeMsg *=%i 0=ESUCCESS -11=EAGAIN -80=ENOMSG
NamedType PowerState *=%i 0=ACTIVE 1=RUNTIME_IDLE 2=SUSPEND_TO_IDLE 3=STANDBY 4=SUSPEND_TO_RAM 5=SUSPEND_TO_DISK 6=SOFT_OFF
TaskState 0xBF 1=dummy, 2=Waiting, 4=New, 8=Terminated, 16=Suspended, 32=Terminating, 128=Ready
32 k_sched_lock
33 k_sched_unlock
34 k_busy_wait Timeout=%u us
35 irq_enable irq=%u
36 irq_disable irq=%u
37 k_mutex_init | Returns %ErrCodePosix
38 k_mutex_unlock | Returns %ErrCodePosix
39 k_mutex_lock mutex=%I, | Returns %ErrCodePosix
40 k_sem_init sem=%I, initial_count=%u, | Returns %ErrCodePosix
41 k_sem_give sem=%I | Returns %ErrCodePosix
42 k_sem_take sem=%I, Timeout=%TimeOut| Returns %ErrCodePosix
91 k_sem_reset sem=%I
43 k_queue_init q=%I
44 k_queue_append q=%I, data=%p | Returns (void)(%ErrCodePosix)
45 k_queue_alloc_append q=%I, data=%p | Returns %ErrCodePosix
46 k_queue_prepend q=%I, data=%p | Returns (void)(%ErrCodePosix)
47 k_queue_alloc_prepend q=%I, data=%p | Returns %ErrCodePosix
48 k_queue_insert q=%I, data=%p | Returns (void)(%ErrCodePosix)
49 k_queue_append_list q=%I, head=%p, tail=%p | Returns %ErrCodePosix
50 k_queue_get q=%I, Timeout=%TimeOut | Returns %p
51 k_queue_remove q=%I, data=%p | Returns &Bool
52 k_queue_cancel_wait q=%I
53 k_queue_peek_head q=%I | Returns %p
54 k_queue_peek_tail q=%I | Returns %p
55 k_stack_init stack=%I, buffer=%p, num_entries=%u
56 k_stack_push stack=%I, data=%p | Returns %ErrCodePosix
57 k_stack_pop stack=%I, data=%p, Timeout=%TimeOut | Returns %ErrCodePosix
58 k_stack_cleanup stack=%I | Returns %ErrCodePosix
59 k_msgq_init msgq=%I, buffer=%p, msg_size=%u, max_msgs=%us
60 k_msgq_put msgq=%I, Timeout=%TimeOut | Returns %ErrCodeMsg
61 k_msgq_get msgq=%I, Timeout=%TimeOut | Returns %ErrCodeMsg
62 k_msgq_cleanup msgq=%I | Returns %ErrCodePosix
63 k_msgq_peek msgq=%I, data=%p | Returns %ErrCodeMsg
64 k_msgq_purge msgq=%I
65 k_mbox_init mbox=%I
66 k_mbox_put mbox=%I, tx_msg=%p, Timeout=%TimeOut | Returns %ErrCodeMsg
67 k_mbox_async_put mbox=%I, tx_msg=%p, sem=%I | Returns (void)(%ErrCodeMsg)
68 k_mbox_get mbox=%I, rx_msg=%p, buffer=%p, Timeout=%TimeOut | Returns %ErrCodeMsg
69 k_mbox_data_get rx_msg=%p, buffer=%p
70 k_mbox_data_block_get rx_msg=%p, pool=%p, block=%p, Timeout=%TimeOut | Returns %ErrCodePosix
71 k_pipe_init pipe=%I, buffer=%p, size=%u
72 k_pipe_cleanup pipe=%I | Returns %ErrCodePosix
73 k_pipe_put pipe=%I, data=%p, bytes_to_write=%u, bytes_written=%u, min_xfer=%u, Timeout=%TimeOut | Returns %ErrCodePosix
74 k_pipe_get pipe=%I, data=%p, bytes_to_read=%u, bytes_read=%u, min_xfer=%u, Timeout=%TimeOut | Returns %ErrCodePosix
76 k_heap_init heap=%I, mem=%p, bytes=%u
77 k_heap_alloc heap=%I, bytes=%u, Timeout=%TimeOut | Returns %p
77 k_heap_calloc heap=%I, num=%u, size=%u, Timeout=%TimeOut | Returns %p
78 k_heap_free heap=%I, mem=%p
79 k_heap_aligned_alloc heap=%I
84 k_mem_slab_init slab=%I, buffer=%p, bock_size=%u, num_blocks=%u | Returns ErrCodePosix
85 k_mem_slab_alloc slab=%I, mem=%p, Timeout=%TimeOut | Returns %ErrCodePosix
86 k_mem_slab_free slab=%I, mem=%p
87 k_timer_init timer=%I, expiry_fn=%I, stop_fn=%I
88 k_timer_start timer=%I, duration=%TimeOut , period=%u ticks
89 k_timer_stop timer=%I
90 k_timer_status_sync timer=%I
91 k_timer_user_data_set timer=%I, user_data=%p
92 k_timer_user_data_get timer=%I | Returns %p
93 timer->expiry_fn timer=%I
94 timer->stop_fn timer=%I
95 k_sleep msec=%u ms | Returns %u
96 k_msleep msec=%u ms | Returns %u
97 k_usleep usec=%u us | Returns %u
98 k_thread_priority_set thread=%t, priority=%u
99 k_thread_wakeup
100 k_thread_abort
101 k_thread_start thread=%t
102 k_thread_suspend
103 k_thread_resume
104 k_thread_join
105 k_thread_yield
106 k_thread_user_mode_enter
107 k_thread_foreach
108 k_thread_foreach_unlocked
155 k_thread_name_set thread=%I
109 k_condvar_init condvar=%I
110 k_condvar_signal condvar=%I
111 k_condvar_broadcast condvar=%I
112 k_condvar_wait condvar=%I
113 k_work_cancel work=%I
114 k_work_canel_delayable dwork=%I
115 k_work_cancel_delayable_sync dwork=%I, sync=%I
116 k_work_cancel_sync dwork=%I, sync=%I
117 k_work_delayable_init dwork=%I
118 k_work_queue_drain queue=%I
119 k_work_flush work=%I
120 k_work_flush_delayable dwork=%I, sync=%I
121 k_work_init work=%I
122 k_work_poll_cancel work=%I
123 k_work_poll_init work=%I
124 k_work_poll_submit work=%I, Timeout=%TimeOut
125 k_work_poll_submit_to_queue work_q=%I, work=%I, Timeout=%TimeOut
126 k_work_queue_start queue=%I
127 k_work_reschedule dwork=%I, Delay=%TimeOut | Returns %u
128 k_work_reschedule_for_queue queue=%I, dwork=%I, Delay=%TimeOut | Returns %u
129 k_work_schedule dwork=%I, Delay=%TimeOut | Returns %u
130 k_work_reschedule_for_queue queue=%I, dwork=%I, Delay=%TimeOut | Returns %u
131 k_work_submit work=%I | Returns %ErrCodePosix
132 k_work_submit_to_queue queue=%I, work=%I | Returns %ErrCodePosix
133 k_work_queue_unplug queue=%I | Returns %ErrCodePosix
142 k_fifo_init fifo=%I
143 k_fifo_cancel_wait fifo=%I
144 k_fifo_alloc_put fifo=%I, data=%I
145 k_fifo_put_list fifo=%I
146 k_fifo_put_slist fifo=%I
147 k_fifo_peak_head fifo=%I
148 k_fifo_peak_tail fifo=%I
149 k_fifo_put fifo=%I, data=%I
150 k_fifo_get fifo=%I, Timeout=%TimeOut
151 k_lifo_init lifo=%I
152 k_lifo_put lifo=%I
153 k_lifo_get lifo=%I, Timeout=%TimeOut
154 k_lifo_alloc_put lifo=%I, data=%I
156 pm_system_suspend ticks=%u | Returns %Bool
157 pm_device_runtime_get dev=%I | Returns %u
158 pm_device_runtime_put dev=%I | Returns %u
159 pm_device_runtime_put_async dev=%I, Delay=%TimeOut | Returns %u
160 pm_device_runtime_enable dev=%I | Returns %u
161 pm_device_runtime_disable dev=%I | Returns %u
162 syscall name=%s
163 named_event name=%s arg0=%u arg1=%u
164 k_event_init event=%I
165 k_event_post event=%I, events=%u, events_mask=%u
166 k_event_wait event=%I, events=%u, options=%u, Timeout=%TimeOut
167 timer->expiry_fn timer=%I
168 timer->stop_fn timer=%I
169 k_sleep ticks=%u ticks | Returns %u`,Ve=new Set(["u","i","d","x","X","p","t","I","s","c"]);function Ye(i){const a=[];let r="",o=!1;for(const l of i){if(l==='"'){o=!o;continue}if(!o&&/\s/.test(l)){r&&a.push(r),r="";continue}r+=l}return r&&a.push(r),a}function fe(i,a="propia"){const r={name:a,apis:new Map,types:new Map,reversePriority:!1};for(const o of i.split(/\r?\n/)){const l=o.trim();if(!l||l.startsWith("#"))continue;if(/^Option\s+ReversePriority/i.test(l)){r.reversePriority=!0;continue}const c=l.match(/^NamedType\s+(\w+)\s+(.*)$/);if(c){const k={values:new Map};for(const p of Ye(c[2])){const P=p.indexOf("=");if(P<0)continue;const W=p.slice(0,P),w=p.slice(P+1);W==="*"?k.def=w:/^-?\d+$/.test(W)?k.values.set(Number(W),w):/^0x[0-9a-f]+$/i.test(W)&&k.values.set(parseInt(W,16),w)}r.types.set(c[1],k);continue}const f=l.match(/^(\d+)\s+(\S+)\s*(.*)$/);if(!f)continue;let[,A,E,n]=f,_;const T=n.indexOf("|");T>=0&&(_=n.slice(T+1).match(/[%&](\w+)/)?.[1],n=n.slice(0,T));const s=[],x=/([\w>\-.[\]]+)=%(\w+)([^=]*?)(?=\s*,?\s*[\w>\-.[\]]+=%|\s*,?\s*$)/g;for(const k of n.matchAll(x)){let p=k[2],P=k[3].replace(/,/g,"").trim();!Ve.has(p)&&!/^[A-Z]/.test(p)&&(P=(p.slice(1)+" "+P).trim(),p=p[0]),s.push({name:k[1],fmt:p,unit:P})}r.apis.set(Number(A),{id:Number(A),name:E,params:s,ret:_})}return r}const Ee=new Map;function _e(i){let a=Ee.get(i);return a||(a=fe(i==="freertos-legacy"?q:i==="freertos-v11"?oe:i==="zephyr"?Ue:"",i),Ee.set(i,a)),a}const ve=(i,a)=>typeof i=="string"?JSON.stringify(i):a.taskName(i)??(a.isAddress?.(i)?Q(i):String(i>>>0)),Q=(i,a=8)=>"0x"+(i>>>0).toString(16).toUpperCase().padStart(a,"0"),Ie=i=>i|0;function Re(i,a,r,o,l=""){if(typeof r=="string")return JSON.stringify(r);let c;switch(a){case"u":c=String(r>>>0);break;case"i":case"d":c=String(Ie(r));break;case"x":case"X":c=Q(r,1);break;case"c":c=String.fromCharCode(r&255);break;case"p":c=Q(r);break;case"t":c=o.taskName(r)??Q(o.address(r));break;case"I":c=o.resourceName(r)??Q(o.address(r));break;case"s":c=String(r);break;default:{const f=i.types.get(a);if(!f){c=String(r>>>0);break}const A=f.values.get(Ie(r))??f.values.get(r>>>0);if(A!==void 0){c=A;break}const E=f.def??"%u",n=E.match(/%(\w)/);c=E.replace(/%\w/,n&&(n[1]==="i"||n[1]==="d")?String(Ie(r)):n?.[1]==="x"?Q(r,1):String(r>>>0))}}return l?`${c} ${l}`:c}function he(i,a,r,o){if(!a)return r.map(c=>ve(c,o)).join(", ");const l=[];return r.forEach((c,f)=>{const A=a.params[f];l.push(A?`${A.name}=${Re(i,A.fmt,c,o,A.unit)}`:ve(c,o))}),l.join(", ")}const d={NOP:0,OVERFLOW:1,ISR_ENTER:2,ISR_EXIT:3,TASK_START_EXEC:4,TASK_STOP_EXEC:5,TASK_START_READY:6,TASK_STOP_READY:7,TASK_CREATE:8,TASK_INFO:9,TRACE_START:10,TRACE_STOP:11,SYSTIME_CYCLES:12,SYSTIME_US:13,SYSDESC:14,MARK_START:15,MARK_STOP:16,IDLE:17,ISR_TO_SCHEDULER:18,TIMER_ENTER:19,TIMER_EXIT:20,STACK_INFO:21,MODULEDESC:22,DATA_SAMPLE:23,INIT:24,NAME_RESOURCE:25,PRINT_FORMATTED:26,NUMMODULES:27,END_CALL:28,TASK_TERMINATE:29,EX:31},ie={MARK:0,NAME_MARKER:1,HEAP_DEFINE:2,HEAP_ALLOC:3,HEAP_ALLOC_EX:4,HEAP_FREE:5,REGISTER_DATA:6},Se=new TextDecoder("utf-8",{fatal:!1});function ge(i,a){let r=a;const o=i.length,l=()=>{let f=0,A=0,E;do{if(r>=o)throw ne;E=i[r++],f+=(E&127)*2**A,A+=7}while(E&128&&A<35);return f},c=()=>{if(r>=o)throw ne;let f=i[r++];if(f===255){if(r+2>o)throw ne;f=i[r]<<8|i[r+1],r+=2}if(r+f>o)throw ne;const A=Se.decode(i.subarray(r,r+f));return r+=f,A};try{if(r>=o)return null;const f=i[r++];if(f===d.NOP)return{id:0,args:[],text:"",payload:null,delta:0,next:r};let A=f,E=[],n="",_=null;if(f<24)switch(f){case d.OVERFLOW:case d.ISR_ENTER:case d.TASK_START_EXEC:case d.TASK_START_READY:case d.TASK_CREATE:case d.SYSTIME_CYCLES:case d.MARK_START:case d.MARK_STOP:case d.TIMER_ENTER:E=[l()];break;case d.TASK_STOP_READY:case d.SYSTIME_US:case d.DATA_SAMPLE:E=[l(),l()];break;case d.TASK_INFO:E=[l(),l()],n=c();break;case d.SYSDESC:n=c();break;case d.STACK_INFO:E=[l(),l(),l(),l()];break;case d.MODULEDESC:E=[l(),l()],n=c();break;default:break}else{r=a,A=l();const s=l();if(r+s>o)throw ne;_=i.subarray(r,r+s),r+=s}const T=l();return{id:A,args:E,text:n,payload:_,delta:T,next:r}}catch(f){if(f===ne)return null;throw f}}const ne=new Error("faltan bytes");class ye{constructor(a){$e(this,"p",0);this.b=a}get more(){return this.p<this.b.length}u32(){let a=0,r=0,o;do o=this.b[this.p++]??0,a+=(o&127)*2**r,r+=7;while(o&128&&this.p<this.b.length&&r<35);return a}str(){let a=this.b[this.p++]??0;a===255&&(a=this.b[this.p]<<8|this.b[this.p+1],this.p+=2);const r=Se.decode(this.b.subarray(this.p,this.p+a));return this.p+=a,r}}function Ce(i,a=0){let r=0;for(let o=a;o<i.length;o++)if(r=i[o]===0?r+1:0,r===10)return o-9;return-1}const Ae={start:"Inicio de la grabación",stop:"Fin de la grabación",init:"Init",sysdesc:"Descripción del sistema",systime:"Hora del sistema","task-info":"Info de tarea","stack-info":"Info de pila","task-create":"Tarea creada","task-terminate":"Tarea terminada","task-run":"Tarea corre","task-stop":"Tarea deja la CPU","task-ready":"Tarea lista","task-block":"Tarea se bloquea",idle:"Idle","isr-enter":"Entra a ISR","isr-exit":"Sale de ISR","isr-sched":"Sale de ISR al planificador","timer-enter":"Entra a timer","timer-exit":"Sale de timer","mark-start":"Inicio de marca","mark-stop":"Fin de marca",mark:"Marca",print:"Mensaje",api:"Llamada","api-end":"Fin de llamada",overflow:"Desbordamiento",data:"Dato",heap:"Heap",module:"Módulo",name:"Nombre de recurso",other:"Evento"},Ne=Ae;function be(i,a=""){return i===void 0?"":i===4?"retardo":i===27?"suspendida":/zephyr/i.test(a)&&i===24?"en espera":`causa ${i}`}const Ke=i=>i===4;function Xe(i,a={}){const r={},o=Ce(i);if(o<0)throw new Error("No es una grabación de SystemView: falta la sincronización (10 bytes en cero).");const l=Se.decode(i.subarray(0,Math.min(o,64*1024)));for(const t of l.split(/\r?\n/)){const y=t.match(/^;\s*([A-Za-z][\w .]*?)\s{2,}(.*)$/)??t.match(/^;\s*(\w+)\s+(.+)$/);y&&(r[y[1].trim()]=y[2].trim())}const c=[];let f=o;for(;f<i.length;){const t=ge(i,f);if(!t)break;f=t.next,t.id!==0&&c.push(t)}const A=i.length-f,E=[];for(const t of c)t.id===d.SYSDESC&&E.push(t.text);const n={};for(const t of E)for(const y of t.split(",")){const H=y.match(/^\s*([A-Z])=(.*)$/);H&&!(H[1]in n)&&(n[H[1]]=H[2].trim())}const _=n.O??"",T=c.some(t=>t.id===d.END_CALL),s=a.api??(/zephyr/i.test(_)?"zephyr":/freertos/i.test(_)?T?"freertos-v11":"freertos-legacy":"none");let x=_e(s);if(a.description){const t=fe(a.description);x={name:t.name,apis:new Map([...x.apis,...t.apis]),types:new Map([...x.types,...t.types]),reversePriority:x.reversePriority||t.reversePriority}}const k={format:"systemview-recording",version:1,header:r,target:{name:n.N??"",device:n.D??"",core:n.C??"",os:_,cpuFreq:0,cycleFreq:1e6,ramBase:0,idShift:0,sysDesc:E,timeOffset:null,api:s,reversePriority:x.reversePriority},bytes:i.length,packets:c.length,duration:0,lost:0,overflows:0,trailing:A,stopped:!1,contexts:[],events:[],resources:{},markers:{},modules:[]},p=k.target,P=c.find(t=>t.id===d.INIT);if(P?.payload){const t=new ye(P.payload);p.cycleFreq=t.u32()||1e6,p.cpuFreq=t.u32(),p.ramBase=t.u32(),p.idShift=t.more?t.u32():0}const W=(t,y,H={})=>{const I={i:k.contexts.length,kind:t,name:y,...H};return k.contexts.push(I),I},w=W("idle","Idle"),ee=W("sched","Planificador"),D=new Map,$=new Map,V=new Map,me=new Map;for(const t of E)for(const y of t.matchAll(/I#(\d+)=([^,]+)/g))me.set(Number(y[1]),y[2].trim());for(const[t,y]of[...me].sort((H,I)=>H[0]-I[0]))$.set(t,W("isr",y,{sid:t,described:!0}));const O=t=>t*2**p.idShift+p.ramBase>>>0,U=t=>Math.floor(((t>>>0)-p.ramBase>>>0)/2**p.idShift),Y=t=>{let y=D.get(t);return y||(y=W("task",Q(O(t)),{sid:t}),D.set(t,y)),y},ae=t=>{let y=$.get(t);return y||(y=W("isr",me.get(t)??`ISR ${t}`,{sid:t}),$.set(t,y)),y},Te=t=>{let y=V.get(t);return y||(y=W("timer",`Timer ${Q(O(t))}`,{sid:t}),V.set(t,y)),y},z=t=>D.get(t)??D.get(U(t)),j={taskName:t=>z(t)?.name,resourceName:t=>k.resources[t]??a.symbol?.(p.ramBase&&t>>>28===p.ramBase>>>28?t:O(t)),address:t=>p.ramBase&&t>>>28===p.ramBase>>>28?t>>>0:O(t),isAddress:t=>t>=65536&&!!p.ramBase&&t>>>28===p.ramBase>>>28},de=1e9/p.cycleFreq;let xe=0,ke=null,L=w;const M=[],N=()=>M[M.length-1]??L,te=new Map,K=k.events,g=(t,y,H,I,u,R={})=>{K.push({i:K.length,t:0,ctx:H.i,type:y,id:t.id,name:R.name??Ae[y],res:I,detail:u,...R})};for(const t of c){xe+=t.delta;const y=xe*de;ke===null&&(ke=y);const H=K.length,I=t.args;switch(t.id){case d.OVERFLOW:k.lost+=I[0],k.overflows++,g(t,"overflow",N(),"",`${I[0]} paquetes perdidos`,{lost:I[0]});break;case d.ISR_ENTER:{const u=ae(I[0]);M.push(u),g(t,"isr-enter",u,u.name,`#${I[0]}`,{target:u.i});break}case d.ISR_EXIT:case d.ISR_TO_SCHEDULER:{const u=M.length&&M[M.length-1].kind==="isr"?M.pop():N();t.id===d.ISR_TO_SCHEDULER&&(L=ee),g(t,t.id===d.ISR_EXIT?"isr-exit":"isr-sched",u,u.kind==="isr"?u.name:"","",{target:u.i});break}case d.TIMER_ENTER:{const u=Te(I[0]);M.push(u),g(t,"timer-enter",u,u.name,"");break}case d.TIMER_EXIT:{const u=M.length&&M[M.length-1].kind==="timer"?M.pop():N();g(t,"timer-exit",u,u.kind==="timer"?u.name:"","");break}case d.TASK_START_EXEC:{const u=Y(I[0]);L=u,M.length=0,g(t,"task-run",u,u.name,"",{target:u.i});break}case d.IDLE:L=w,M.length=0,g(t,"idle",w,"","",{target:w.i});break;case d.TASK_STOP_EXEC:{const u=N();L=ee,g(t,"task-stop",u,u.kind==="task"?u.name:"","",{target:u.i});break}case d.TASK_START_READY:{const u=Y(I[0]);g(t,"task-ready",N(),u.name,"",{target:u.i});break}case d.TASK_STOP_READY:{const u=Y(I[0]);g(t,"task-block",N(),u.name,be(I[1],_),{target:u.i,cause:I[1]});break}case d.TASK_CREATE:{const u=Y(I[0]);g(t,"task-create",N(),u.name,Q(O(I[0])),{target:u.i});break}case d.TASK_INFO:{const u=I[1]|0;let R;/^idle\d*$/i.test(t.text)&&(!D.has(I[0])||D.get(I[0])===w)?(R=w,D.set(I[0],w),w.sid=I[0],w.prio=u):(R=Y(I[0]),R.name=t.text,R.prio=u),g(t,"task-info",N(),t.text,`prioridad ${u}, ${Q(O(I[0]))}`,{target:R.i});break}case d.STACK_INFO:{const u=D.get(I[0])??Y(I[0]);u.stack={base:I[1],size:I[2],used:I[3]},g(t,"stack-info",N(),u.name,`base ${Q(I[1])}, tamaño ${I[2]} B${I[3]?`, usado ${I[3]} B`:""}`,{target:u.i});break}case d.TRACE_START:g(t,"start",N(),"","");break;case d.TRACE_STOP:k.stopped=!0;break;case d.SYSTIME_CYCLES:case d.SYSTIME_US:{const u=t.id===d.SYSTIME_US?(I[0]+I[1]*4294967296)*1e3:I[0]*de;p.timeOffset===null&&(p.timeOffset=u-(y-ke)),g(t,"systime",N(),"",t.id===d.SYSTIME_US?`${Oe(u)} s`:`${I[0]} ciclos`);break}case d.SYSDESC:g(t,"sysdesc",N(),"",t.text);break;case d.MARK_START:case d.MARK_STOP:{const u=k.markers[I[0]]??`Marca ${I[0]}`;g(t,t.id===d.MARK_START?"mark-start":"mark-stop",N(),u,"",{mark:I[0]});break}case d.MODULEDESC:k.modules.push({id:I[0],offset:I[1],desc:t.text}),g(t,"module",N(),"",`módulo ${I[0]}, desde ${I[1]}: ${t.text}`);break;case d.DATA_SAMPLE:g(t,"data",N(),`Dato ${I[0]}`,String(I[1]));break;default:{const u=t.payload?new ye(t.payload):null;if(!u){g(t,"other",N(),"",`id ${t.id}`);break}switch(t.id){case d.INIT:{g(t,"init",N(),"",`Frec. de ciclos: ${p.cycleFreq}, frec. de CPU: ${p.cpuFreq}, base de ids: ${Q(p.ramBase)}, corrimiento de ids: ${p.idShift}`);break}case d.NAME_RESOURCE:{const R=u.u32(),C=u.str();k.resources[R]=C,g(t,"name",N(),C,Q(O(R)));break}case d.PRINT_FORMATTED:{const R=u.str(),C=u.more?u.u32():0,B=u.more?u.u32():0,F=[];for(let G=0;G<B&&u.more;G++)F.push(u.u32());g(t,"print",N(),"",Pe(R,F),{level:C&3,name:C&3?(C&3)===1?"Aviso":"Error":"Mensaje"});break}case d.NUMMODULES:g(t,"module",N(),"",`${u.u32()} módulos`,{name:"Módulos"});break;case d.TASK_TERMINATE:{const R=Y(u.u32());g(t,"task-terminate",N(),R.name,"",{target:R.i});break}case d.END_CALL:{const R=u.u32(),C=u.more?u.u32():void 0,B=N(),F=te.get(B.i);let G;if(F){let J=F.length-1;for(;J>=0&&F[J].api!==R;)J--;J>=0&&(G=F[J],F.length=J)}const X=x.apis.get(R),ue=C===void 0?"":X?.ret?`Devuelve ${ze(x,X.ret,C)}`:`Devuelve ${C>>>0}`;g(t,"api-end",B,"",ue,{name:`Fin de ${X?.name??`API ${R}`}`,api:R,ret:C,dur:G?y-G.t:void 0});break}case d.EX:{const R=u.u32();if(R===ie.NAME_MARKER){const C=u.u32(),B=u.str();k.markers[C]=B,g(t,"name",N(),B,`marca ${C}`)}else if(R===ie.MARK){const C=u.u32(),B=k.markers[C]??`Marca ${C}`;g(t,"mark",N(),B,u.more?u.str():"",{mark:C})}else if(R===ie.REGISTER_DATA){const C=u.u32();g(t,"name",N(),u.more?u.str():`Dato ${C}`,`canal ${C}`)}else if(R===ie.HEAP_DEFINE){const C=u.u32(),B=u.u32(),F=u.u32();g(t,"heap",N(),Q(O(C)),`define ${F*2**p.idShift} B en ${Q(O(B))}`,{name:"Heap: define"})}else if(R===ie.HEAP_ALLOC||R===ie.HEAP_ALLOC_EX){const C=u.u32(),B=u.u32(),F=u.u32();g(t,"heap",N(),Q(O(C)),`${F*2**p.idShift} B en ${Q(O(B))}`,{name:"Heap: reserva"})}else if(R===ie.HEAP_FREE){const C=u.u32(),B=u.u32();g(t,"heap",N(),Q(O(C)),`libera ${Q(O(B))}`,{name:"Heap: libera"})}else g(t,"other",N(),"",`extendido ${R}`);break}default:{const R=x.apis.get(t.id),C=[];if(R)for(const G of R.params){if(!u.more)break;C.push(G.fmt==="s"?u.str():u.u32())}for(;u.more;)C.push(u.u32());const B=N();if(s!=="freertos-legacy"){let G=te.get(B.i);G||te.set(B.i,G=[]),G.push({api:t.id,t:y}),G.length>64&&G.shift()}let F="";if(R){const G=R.params.findIndex(ue=>ue.fmt==="I"||ue.fmt==="t"),X=C[G];G>=0&&typeof X=="number"&&(F=R.params[G].fmt==="t"?j.taskName(X)??Q(j.address(X)):j.resourceName(X)??Q(j.address(X)))}g(t,"api",B,F,he(x,R,C,j),{name:R?.name??`API ${t.id}`,api:t.id,values:C})}}}}for(let u=H;u<K.length;u++)K[u].t=Math.round((y-(ke??0))*1e3)/1e3}return k.duration=K.length?K[K.length-1].t:0,k}function ze(i,a,r){if(a==="p")return Q(r);if(a==="i"||a==="d")return String(r|0);const o=i.types.get(a);if(o){const l=o.values.get(r|0)??o.values.get(r>>>0);return l!==void 0?l:String(o.def&&/%i/.test(o.def)?r|0:r>>>0)}return String(r>>>0)}function Pe(i,a){let r=0;return i.replace(/%([-0 +#]*)(\d*)(?:\.\d+)?(l{0,2}|h{0,2})([diuxXcps%])/g,(o,l,c,f,A)=>{if(A==="%")return"%";const E=a[r++];if(E===void 0)return"";let n;switch(A){case"d":case"i":n=String(E|0);break;case"u":n=String(E>>>0);break;case"x":n=(E>>>0).toString(16);break;case"X":n=(E>>>0).toString(16).toUpperCase();break;case"p":n=Q(E);break;case"c":n=String.fromCharCode(E&255);break;default:n=String(E)}const _=Number(c)||0;return n.length<_&&(n=l.includes("-")?n.padEnd(_):n.padStart(_,l.includes("0")?"0":" ")),n})}function Oe(i){const a=(i/1e9).toFixed(9),[r,o]=a.split(".");return`${r}.${o.slice(0,3)} ${o.slice(3,6)} ${o.slice(6)}`}const ce=Number.POSITIVE_INFINITY;function Me(i){const a=i.contexts,r=a.length,o=i.events,l=a.map(()=>[]),c=a.map(()=>[]),f=a.map(()=>[]),A=a.map(()=>[]),E=[],n=a.map(e=>({ctx:e.i,activations:0,runs:0,runTotal:0,runMin:ce,runMax:0,runAvg:0,cpu:0,respMax:0,respAvg:0,latMax:0,latAvg:0,blockedBy:new Map,readyTotal:0,delayed:0,suspended:0,first:-1,last:-1})),_=a.map(()=>!1),T=new Uint8Array(r),s=new Int32Array(r).fill(-1),x=new Uint8Array(r),k=new Float64Array(r).fill(-1),p=new Float64Array(r),P=new Float64Array(r).fill(-1),W=new Float64Array(r),w=new Float64Array(r),ee=new Float64Array(r),D=a.findIndex(e=>e.kind==="idle"),$=a.findIndex(e=>e.kind==="sched"),V=e=>a[e].kind==="task",me=a.filter(e=>e.kind==="task").map(e=>e.i);let O=D>=0?D:0;const U=[],Y=()=>U.length?U[U.length-1]:O;let ae=0;const Te=(e,m,v)=>{const h=e.length;h&&e[h-1]===m?e[h-1]=v:e.push(m,v)},z=(e,m)=>{if(k[e]<0)return;const v=n[e],h=p[e];v.activations++,v.runMin=Math.min(v.runMin,h),v.runMax=Math.max(v.runMax,h);const Z=m-k[e];A[e].push(k[e],m,h),v.respMax=Math.max(v.respMax,Z),W[e]+=Z,k[e]=-1,p[e]=0,P[e]=-1},j=(e,m)=>{k[e]<0&&(k[e]=m,p[e]=0,P[e]=-1)},de=(e,m)=>{k[e]>=0&&P[e]<0&&(P[e]=m-k[e],n[e].latMax=Math.max(n[e].latMax,P[e]),w[e]+=P[e],ee[e]++)},xe=e=>{if(e<=ae)return;const m=Y(),v=e-ae;Te(l[m],ae,e),n[m].runTotal+=v,(k[m]>=0||a[m].kind!=="task")&&(p[m]+=v);for(const h of me)h!==m&&(T[h]===1?(Te(c[h],ae,e),n[h].readyTotal+=v,n[h].blockedBy.set(m,(n[h].blockedBy.get(m)??0)+v),h===L&&N.set(m,(N.get(m)??0)+v)):T[h]===2&&(Te(f[h],ae,e),Ke(s[h])?n[h].delayed+=v:n[h].suspended+=v));ae=e},ke=(e,m)=>{const v=Y();v!==e&&(_[v]=!0,V(e)&&T[e]===2&&!x[e]&&z(e,m),(a[e].kind==="idle"||a[e].kind==="sched")&&z(e,m),(a[v].kind==="idle"||a[v].kind==="sched")&&(j(v,m),n[v].runs++),V(v)&&de(v,m))};let L=-1,M=0;const N=new Map,te=a.map(()=>[]),K=a.map(()=>""),g=i.target.reversePriority,t=(e,m)=>g?e<m:e>m,y=/delay|sleep|take|receive|recv|_get$|lock|wait|pend|join|suspend|peek|select/i,H=/delay|sleep/i,I=/mutex_lock|TakeMutex|_lock$/i;let u=0;const R=(e,m,v)=>{const h=te[e].find(pe=>y.test(pe)),Z=K[e],S=a[e].prio??0,le=a[m].prio??0;if(!(!!h||H.test(Z)||/suspend/i.test(Z)||a[m].kind==="idle"||a[m].kind==="task"&&t(S,le)))return;u++,T[e]=2,s[e]=H.test(h??Z)?4:27,E.push({t:M,ctx:e,cause:s[e]});const se=c[e];se.length&&se[se.length-1]===v&&(se[se.length-2]>=M?se.length-=2:se[se.length-1]=M);let He=0;for(const[pe,qe]of N)n[e].blockedBy.set(pe,(n[e].blockedBy.get(pe)??0)-qe),He+=qe;n[e].readyTotal-=He,v>M&&(Te(f[e],M,v),s[e]===4?n[e].delayed+=v-M:n[e].suspended+=v-M),h&&I.test(h)?x[e]=1:z(e,M)},C=new Map,B=[];let F=O,G=0,X=0,ue=0,J=0,De=0;const Ge=new Set;for(const e of o){const m=e.t;xe(m),Ge.add(e.type);const v=Y(),h=e.target;h!==void 0&&h>=0&&(n[h].first<0&&(n[h].first=m),n[h].last=m);const Z=e.type==="task-run"||e.type==="idle";if(Z&&L<0&&V(O)&&O!==(e.type==="idle"?D:h)&&(L=O,M=m,N.clear()),Z&&L>=0){const S=e.type==="idle"?D:h;S!==L&&T[L]===1&&R(L,S,m),S!==L&&(K[L]=""),L=-1,N.clear()}if(e.type==="api"&&V(e.ctx)&&(K[e.ctx]=e.name,i.target.api!=="freertos-legacy"&&i.target.api!=="none"&&te[e.ctx].push(e.name)),e.type==="api-end"&&V(e.ctx)){const S=te[e.ctx].lastIndexOf(e.name.replace(/^Fin de /,""));S>=0&&(te[e.ctx].length=S)}switch(e.type){case"task-run":{G++;const S=h;for(const le of U)z(le,m);U.length=0,O=S,V(S)&&(_[S]=!0,x[S]=0,T[S]!==1&&(T[S]=1),j(S,m),v!==S&&n[S].runs++);break}case"idle":for(const S of U)z(S,m);U.length=0,O=D;break;case"task-stop":O=$>=0?$:D;break;case"isr-enter":case"timer-enter":{const S=h??e.ctx;U.push(S),_[S]=!0,n[S].runs++,j(S,m),e.type==="isr-enter"?X++:De++;break}case"isr-exit":case"isr-sched":case"timer-exit":{const S=U[U.length-1];S!==void 0&&a[S].kind!=="task"&&(e.type==="timer-exit"?a[S].kind==="timer":a[S].kind==="isr")&&(U.pop(),z(S,m)),e.type==="isr-sched"&&(O=$>=0?$:O);break}case"task-ready":{const S=h;V(S)&&(_[S]=!0,x[S]=0,T[S]!==1&&(T[S]=1,j(S,m)));break}case"task-block":{const S=h;if(V(S)){_[S]=!0,T[S]=2,s[S]=e.cause??-1;const le=te[S].some(We=>I.test(We));Y()!==S&&!le&&z(S,m),le&&(x[S]=1)}break}case"mark-start":C.set(e.mark??-1,{s:m,ctx:e.ctx}),J++;break;case"mark-stop":{const S=C.get(e.mark??-1);S&&(B.push({mark:e.mark??-1,name:e.res,ctx:S.ctx,s:S.s,e:m}),C.delete(e.mark??-1));break}case"mark":J++,B.push({mark:e.mark??-1,name:e.res,ctx:e.ctx,s:m,e:m});break;case"print":ue++;break}!Z&&V(F)&&O!==F&&L<0&&(L=F,M=m,N.clear()),F=O,ke(v,m)}const re=i.duration;xe(re);for(let e=0;e<r;e++)k[e]>=0&&(n[e].runTotal>0||a[e].kind==="task")&&z(e,re);for(const[e,m]of C)B.push({mark:e,name:i.markers[e]??`Marca ${e}`,ctx:m.ctx,s:m.s,e:re});for(const e of n)e.runMin===ce&&(e.runMin=0),e.runAvg=e.activations?e.runTotal/e.activations:0,e.respAvg=e.activations?W[e.ctx]/e.activations:0,e.latAvg=ee[e.ctx]?w[e.ctx]/ee[e.ctx]:0,e.cpu=re>0?e.runTotal/re:0,e.runTotal>0&&(_[e.ctx]=!0);const st=a.filter(e=>e.kind==="task"&&(_[e.i]||e.prio!==void 0)).sort((e,m)=>{const v=e.prio??(g?ce:-ce),h=m.prio??(g?ce:-ce);return(g?v-h:h-v)||e.name.localeCompare(m.name)}),Fe=a.filter(e=>e.kind==="isr"||e.kind==="timer"),it=[...st.map(e=>e.i),...D>=0?[D]:[],...$>=0&&_[$]?[$]:[],...Fe.filter(e=>_[e.i]).map(e=>e.i),...Fe.filter(e=>!_[e.i]).map(e=>e.i)],we=e=>a.filter(m=>m.kind===e).reduce((m,v)=>m+n[v.i].runTotal,0),ut={events:o.length,duration:re,taskSwitches:G,tasks:a.filter(e=>e.kind==="task").length,isrs:a.filter(e=>e.kind==="isr").length,isrsUsed:a.filter(e=>e.kind==="isr"&&_[e.i]).length,interrupts:X,interruptTime:we("isr"),timers:a.filter(e=>e.kind==="timer").length,timerRuns:De,timerTime:we("timer"),markers:J,prints:ue,overflows:i.overflows,lost:i.lost,idleTime:D>=0?n[D].runTotal:0,schedTime:$>=0?n[$].runTotal:0,cpuLoad:re>0?1-(D>=0?n[D].runTotal:0)/re:0,inferredBlocks:u},Le=new Float64Array(o.length);for(let e=0;e<o.length;e++)Le[e]=o[e].t;return{rec:i,duration:re,rows:it,used:_,run:l,ready:c,blocked:f,stats:n,jobs:A,inferred:E,marks:B,summary:ut,times:Le,types:[...Ge]}}function je(i,a){const r=i.times;let o=0,l=r.length;for(;o<l;){const c=o+l>>1;r[c]<a?o=c+1:l=c}return o}function Qe(i,a){let r=0,o=i.length>>1;for(;r<o;){const l=r+o>>1;i[2*l+1]<=a?r=l+1:o=l}return r*2}function Je(i,a,r,o){const l=(r-a)/o;return i.run.map(c=>{if(!c.length)return null;const f=new Float64Array(o);let A=!1;for(let E=Qe(c,a);E<c.length;E+=2){const n=Math.max(c[E],a),_=Math.min(c[E+1],r);if(c[E]>=r)break;if(_<=n)continue;A=!0;let T=Math.floor((n-a)/l),s=n;for(;s<_&&T<o;){const x=a+(T+1)*l,k=Math.min(_,x);f[T]+=(k-s)/l,s=k,T++}}return A?f:null})}function Ze(i,a){const r=c=>/[;"\n]/.test(c)?`"${c.replace(/"/g,'""')}"`:c,o=["#;Tiempo (s);Contexto;Evento;Recurso;Detalle"],l=a?a.length:i.events.length;for(let c=0;c<l;c++){const f=i.events[a?a[c]:c];o.push([f.i,(f.t/1e9).toFixed(9),r(i.contexts[f.ctx]?.name??""),r(f.name),r(f.res),r(f.detail)].join(";"))}return o.join(`\r
`)+`\r
`}const Be={ACT:"Activación",JOB:"Fin de trabajo",TAKE:"Toma",GIVE:"Entrega",INHERIT:"Hereda prioridad",RESTORE:"Recupera prioridad",NOTIFY:"Notifica",Q_SEND:"Envía a la cola",Q_RECV:"Recibe de la cola",DATA:"Dato",MALLOC:"Heap: reserva",FREE:"Heap: libera"};function et(i,a={}){const r={format:"systemview-recording",version:1,header:{},target:{name:i.meta?.name??"",device:"",core:"",os:a.os??"",cpuFreq:0,cycleFreq:1e6,ramBase:0,idShift:0,sysDesc:[],timeOffset:null,api:"none",reversePriority:!!a.reversePriority},bytes:0,packets:i.events.length,duration:Math.round((i.meta?.duration??0)*1e3),lost:0,overflows:0,trailing:0,stopped:!0,contexts:[],events:[],resources:{},markers:{},modules:[],keys:[]},o=r.contexts,l=(T,s,x,k={})=>{const p={i:o.length,kind:T,name:s,...k};return o.push(p),r.keys.push(x),p},c=l("idle","Idle",""),f=new Map;for(const T of i.contexts){if(T.type==="idle"){f.set(T.id,c),r.keys[c.i]=T.id,c.color=T.color;continue}f.set(T.id,l(T.type==="isr"?"isr":"task",T.name,T.id,{prio:T.prio,color:T.color,sid:o.length}))}const A=new Map,E=[];let n=c;const _=()=>E[E.length-1]??n;for(const T of i.events){const s=f.get(T.ctx);if(!s)continue;const x=Math.round(T.t*1e3),k=(p,P,W,w,ee={})=>r.events.push({i:r.events.length,t:x,ctx:P.i,type:p,id:0,name:ee.name??Ne[p],res:W,detail:w,...ee});switch(T.type){case"RUN":if(s.kind==="isr")break;n=s,E.length=0,s.kind==="idle"?k("idle",s,"","",{target:s.i}):k("task-run",s,s.name,T.prio!==void 0&&T.prio!==s.prio?`prioridad ${T.prio}`:"",{target:s.i});break;case"READY":s.kind==="task"&&k("task-ready",_(),s.name,T.detail,{target:s.i});break;case"BLOCK":case"DELAY":s.kind==="task"&&k("task-block",_(),s.name,T.detail,{target:s.i,cause:T.type==="DELAY"?4:27});break;case"ISR_ENTER":E.push(s),k("isr-enter",s,s.name,T.detail,{target:s.i});break;case"ISR_EXIT":{const p=E.lastIndexOf(s);p>=0&&E.splice(p,1),k("isr-exit",s,s.name,"",{target:s.i});break}case"PRINT":k("print",s,"",T.detail);break;case"MARK_START":case"MARK_STOP":{const p=T.mark??T.detail;let P=A.get(p);P===void 0&&(P=A.size,A.set(p,P),r.markers[P]=p),k(T.type==="MARK_START"?"mark-start":"mark-stop",s,p,"",{mark:P});break}case"DATA":k("data",s,T.ch??"",String(T.v??T.detail));break;case"MALLOC":case"FREE":k("heap",s,T.detail,`${T.v??0} B${T.free!==void 0?`, quedan ${T.free} B`:""}`,{name:Be[T.type]});break;default:k("api",s,T.detail,T.detail,{name:Be[T.type]??T.type});break}}return!r.duration&&r.events.length&&(r.duration=r.events[r.events.length-1].t),r}function tt(i,a=Me(i),r=i.target.name||"SystemView"){const o=i.contexts,l=s=>Math.round(s/100)/10,c=s=>s.kind==="idle"?"idle":s.kind==="isr"?`isr${s.sid??s.i}`:`c${s.i}`,f=[],A=new Set,E=i.target.reversePriority;for(const s of a.rows){const x=o[s];if(!a.used[s]||x.kind==="sched"||x.kind==="timer")continue;A.add(s);const k=x.kind==="isr"?200+(x.sid??0):x.kind==="idle"?0:E?100-(x.prio??0):x.prio??0;f.push({id:c(x),name:x.kind==="idle"?"IDLE":x.name,type:x.kind==="isr"?"isr":x.kind==="idle"?"idle":"task",prio:k,color:x.color??""})}const n=[],_=(s,x,k,p="",P={})=>{A.has(k.i)&&n.push({t:l(s),type:x,ctx:c(k),detail:p,...P})};for(const s of i.events){const x=s.target!==void 0?o[s.target]:void 0;switch(s.type){case"task-run":x&&_(s.t,"RUN",x);break;case"idle":_(s.t,"RUN",o[s.ctx]);break;case"task-ready":x&&_(s.t,"READY",x);break;case"task-block":x&&_(s.t,s.cause===4?"DELAY":"BLOCK",x,s.detail||"espera");break;case"isr-enter":x&&_(s.t,"ISR_ENTER",x,x.name);break;case"isr-exit":case"isr-sched":x&&x.kind==="isr"&&_(s.t,"ISR_EXIT",x);break;case"print":_(s.t,"PRINT",o[s.ctx],s.detail);break;case"mark-start":case"mark-stop":_(s.t,s.type==="mark-start"?"MARK_START":"MARK_STOP",o[s.ctx],s.res,{mark:s.res});break}}for(const s of a.inferred)_(s.t,s.cause===4?"DELAY":"BLOCK",o[s.ctx],s.cause===4?"retardo":"espera");a.jobs.forEach((s,x)=>{if(o[x].kind==="task")for(let k=0;k<s.length;k+=3)_(s[k],"ACT",o[x],"activación",{rel:l(s[k])}),s[k+1]<i.duration&&_(s[k+1],"JOB",o[x],"fin de trabajo")});const T={JOB:0,DELAY:1,BLOCK:1,ACT:2,READY:3,RUN:4};return n.sort((s,x)=>s.t-x.t||(T[s.type]??5)-(T[x.type]??5)),{format:"classbots-trace",version:1,meta:{name:r,source:`SystemView · ${[i.target.os,i.target.device].filter(Boolean).join(" · ")}`,duration:l(i.duration),unit:"us"},contexts:f,events:n}}const rt="0.1.0+b419841",at=1;b.SV_EVT=d,b.SV_TYPE_NAME=Ne,b.analyzeRecording=Me,b.blockCause=be,b.builtinDescription=_e,b.cpuLoad=Je,b.eventAt=je,b.eventsCsv=Ze,b.fmtSec=Oe,b.formatParams=he,b.formatValue=Re,b.formatVersion=at,b.hex=Q,b.parseDescription=fe,b.parseSvdat=Xe,b.printf=Pe,b.readPacket=ge,b.recordingFromTrace=et,b.spanFrom=Qe,b.svSyncAt=Ce,b.traceFromRecording=tt,b.version=rt,Object.defineProperty(b,Symbol.toStringTag,{value:"Module"})});
